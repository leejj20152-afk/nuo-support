import "server-only";

import { appBaseUrl, displayLabel, formatPhone, formatVisit } from "@/lib/format";
import { sendAlimtalk } from "@/lib/solapi";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Job, MatchingMember, Profile } from "@/lib/types";

export type NotifyMode = "sent" | "dry_run" | "empty" | "skipped" | "failed" | "app_only";

export type NotifyOpenedResult = {
  mode: NotifyMode;
  sentCount: number;
  dryRunCount: number;
  failedCount: number;
};

async function loadRequester(profileId: string) {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin.from("profiles").select("*").eq("id", profileId).maybeSingle();
  return (data as Profile | null) ?? null;
}

function clip(text: string, max = 180) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function jobLink(jobId: string) {
  return `${appBaseUrl()}/jobs/${jobId}`;
}

function openTemplateVariables(job: Pick<Job, "address_detail" | "visit_at" | "work_type" | "description">, contact: string, detail?: string) {
  return {
    "#{가맹점명}": clip(job.address_detail, 80) || "현장",
    "#{업무희망일}": formatVisit(job.visit_at),
    "#{의뢰유형}": clip(job.work_type, 30) || "기타",
    "#{연락처}": contact || "연락처 없음",
    "#{의뢰내용}": detail || clip(job.description) || "내용 없음",
  };
}

export async function notifyJobOpened(
  job: Job,
  members: MatchingMember[],
  skipped: boolean,
): Promise<NotifyOpenedResult> {
  if (skipped) return { mode: "skipped", sentCount: 0, dryRunCount: 0, failedCount: 0 };
  if (members.length === 0) return { mode: "empty", sentCount: 0, dryRunCount: 0, failedCount: 0 };

  const requester = await loadRequester(job.requester_id);
  const variables = openTemplateVariables(job, requester ? formatPhone(requester.phone) : "");
  const link = jobLink(job.id);
  let dryRunCount = 0;
  let sentCount = 0;
  let failedCount = 0;

  for (const member of members) {
    const text = [
      "[누오서포트] 새 현장 의뢰",
      `가맹점명: ${variables["#{가맹점명}"]}`,
      `업무희망일: ${variables["#{업무희망일}"]}`,
      `의뢰유형: ${variables["#{의뢰유형}"]}`,
      `연락처: ${variables["#{연락처}"]}`,
      `의뢰내용: ${variables["#{의뢰내용}"]}`,
      `수락 화면: ${link}`,
    ].join("\n");

    const result = await sendAlimtalk({
      to: member.phone,
      text,
      templateId: process.env.SOLAPI_TPL_JOB_OPEN,
      variables,
    });

    if (result.dryRun) dryRunCount += 1;
    else if (result.ok) sentCount += 1;
    else failedCount += 1;
  }

  const mode: NotifyMode =
    sentCount > 0 ? "sent" : dryRunCount > 0 ? "dry_run" : failedCount > 0 ? "failed" : "empty";

  return { mode, sentCount, dryRunCount, failedCount };
}

export async function notifyJobMatched(jobId: string) {
  const admin = createAdminClient();
  if (!admin) {
    console.info(`[solapi:dry-run] 수락 알림을 건너뜁니다. SUPABASE_SERVICE_ROLE_KEY 없음 (job ${jobId})`);
    return;
  }

  const { data: job, error: jobError } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
  if (jobError || !job || !job.matched_profile_id) {
    console.error(`[solapi] 수락 알림 대상 의뢰를 찾지 못했습니다. ${jobError?.message ?? jobId}`);
    return;
  }

  const [{ data: requester }, { data: accepter }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", job.requester_id).maybeSingle(),
    admin.from("profiles").select("*").eq("id", job.matched_profile_id).maybeSingle(),
  ]);

  if (!requester || !accepter) {
    console.error("[solapi] 의뢰자 또는 수락자 프로필이 없습니다.");
    return;
  }

  const requesterProfile = requester as Profile;
  const accepterProfile = accepter as Profile;
  const label = displayLabel(accepterProfile.member_type, accepterProfile.company_name, accepterProfile.contact_name);
  const phone = formatPhone(accepterProfile.phone);
  const link = `${appBaseUrl()}/jobs/${jobId}`;
  const area = `${job.sido} ${job.sigungu}`;
  const text = [
    "[누오서포트] 의뢰가 수락되었습니다",
    "",
    `수락자: ${label}`,
    `담당자: ${accepterProfile.contact_name}`,
    `연락처: ${phone}`,
    `지역: ${area}`,
    `작업: ${job.work_type}`,
    "",
    "매칭된 양쪽 연락처가 앱에 공개되었습니다.",
    link,
  ].join("\n");

  await sendAlimtalk({
    to: requesterProfile.phone,
    text,
    templateId: process.env.SOLAPI_TPL_JOB_MATCHED,
    variables: {
      "#{수락자}": label,
      "#{담당자}": accepterProfile.contact_name,
      "#{연락처}": phone,
      "#{지역}": area,
      "#{작업}": job.work_type,
      "#{링크}": link,
    },
  });
}

async function notifyRequesterStatus(jobId: string, detail: string, templateId: string | undefined, contactProfileId: string) {
  const admin = createAdminClient();
  if (!admin) {
    console.info(`[solapi:dry-run] 상태 알림을 건너뜁니다. SUPABASE_SERVICE_ROLE_KEY 없음 (job ${jobId})`);
    return { dryRun: true as const };
  }

  const [{ data: job }, { data: requester }, { data: contact }] = await Promise.all([
    admin.from("jobs").select("*").eq("id", jobId).maybeSingle(),
    admin.from("jobs").select("requester_id").eq("id", jobId).maybeSingle(),
    admin.from("profiles").select("*").eq("id", contactProfileId).maybeSingle(),
  ]);

  if (!job) {
    console.error(`[solapi] 상태 알림 의뢰를 찾지 못했습니다. ${jobId}`);
    return { dryRun: false as const };
  }

  const requesterId = requester?.requester_id as string | undefined;
  const { data: requesterProfile } = requesterId
    ? await admin.from("profiles").select("*").eq("id", requesterId).maybeSingle()
    : { data: null };
  if (!requesterProfile || !contact) {
    console.error("[solapi] 상태 알림 대상 프로필이 없습니다.");
    return { dryRun: false as const };
  }

  const typedJob = job as Job;
  const contactProfile = contact as Profile;
  const variables = openTemplateVariables(typedJob, formatPhone(contactProfile.phone), clip(detail, 180));
  const text = [
    "[누오서포트] 의뢰 상태",
    `가맹점명: ${variables["#{가맹점명}"]}`,
    `업무희망일: ${variables["#{업무희망일}"]}`,
    `의뢰유형: ${variables["#{의뢰유형}"]}`,
    `연락처: ${variables["#{연락처}"]}`,
    `의뢰내용: ${variables["#{의뢰내용}"]}`,
    `의뢰 화면: ${jobLink(jobId)}`,
  ].join("\n");

  return sendAlimtalk({
    to: (requesterProfile as Profile).phone,
    text,
    templateId,
    variables,
  });
}

export async function notifyJobCompleted(jobId: string, accepterId: string) {
  const result = await notifyRequesterStatus(
    jobId,
    "작업이 완료되었습니다.",
    process.env.SOLAPI_TPL_JOB_COMPLETED,
    accepterId,
  );
  return result;
}

export async function notifyJobCancelled(jobId: string, cancellerId: string, reason: string) {
  return notifyRequesterStatus(
    jobId,
    `수락이 취소되었습니다. 사유: ${reason}`,
    process.env.SOLAPI_TPL_JOB_CANCELLED,
    cancellerId,
  );
}
