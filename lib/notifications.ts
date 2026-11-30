import "server-only";

import { appBaseUrl, displayLabel, formatPhone, formatVisit, shortSido } from "@/lib/format";
import { formatScore10, formatStars5 } from "@/lib/rating-utils";
import { getSingleWorkerRatingStats } from "@/lib/ratings";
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

function openTemplateVariables(
  job: Pick<Job, "sido" | "sigungu" | "visit_at" | "work_type" | "description" | "fee">,
  contact: string,
  requesterCompany?: string,
) {
  const regionLabel = `${shortSido(job.sido)} ${job.sigungu}`.trim();
  const detail = clip(job.description) || "내용 없음";
  const feeText = typeof job.fee === "number" && job.fee > 0 ? `${job.fee.toLocaleString()}원` : "협의";

  return {
    "#{의뢰업체}": clip(requesterCompany || "회원사", 50),
    "#{연락처}": contact || "연락처 없음",
    "#{의뢰지역}": regionLabel,
    "#{업무희망일}": formatVisit(job.visit_at),
    "#{의뢰유형}": clip(job.work_type, 30) || "기타작업",
    "#{의뢰내용}": detail,
    "#{의뢰금액}": feeText,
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
  const requesterCompany = requester?.member_type === "freelancer" ? "개인 프리랜서" : requester?.company_name;
  const variables = openTemplateVariables(job, requester ? formatPhone(requester.phone) : "", requesterCompany);
  const link = jobLink(job.id);
  let dryRunCount = 0;
  let sentCount = 0;
  let failedCount = 0;

  const sendPromises = members.map(async (member) => {
    const text = [
      "[누오서포트] 업무의뢰서 접수 안내",
      "",
      `■ 의뢰업체 : ${variables["#{의뢰업체}"]}`,
      `■ 의뢰자 연락처 : ${variables["#{연락처}"]}`,
      `■ 의뢰지역 : ${variables["#{의뢰지역}"]}`,
      `■ 작업희망일 : ${variables["#{업무희망일}"]}`,
      `■ 의뢰유형 : ${variables["#{의뢰유형}"]}`,
      `■ 의뢰내용 : ${variables["#{의뢰내용}"]}`,
      `■ 의뢰금액 : ${variables["#{의뢰금액}"]}`,
      "",
      link,
    ].join("\n");

    try {
      return await sendAlimtalk({
        to: member.phone,
        text,
        templateId: process.env.SOLAPI_TPL_JOB_OPEN,
        variables,
      });
    } catch (sendErr) {
      console.error(`[notifications:sendAlimtalk] ${member.phone} 전송 실패:`, sendErr);
      return { ok: false, dryRun: false, reason: sendErr instanceof Error ? sendErr.message : "전송 오류" };
    }
  });

  const results = await Promise.all(sendPromises);
  for (const res of results) {
    if (res.dryRun) dryRunCount += 1;
    else if (res.ok) sentCount += 1;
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

  const [{ data: requester }, { data: accepter }, { data: accepterRegions }, workerStats] = await Promise.all([
    admin.from("profiles").select("*").eq("id", job.requester_id).maybeSingle(),
    admin.from("profiles").select("*").eq("id", job.matched_profile_id).maybeSingle(),
    admin.from("profile_regions").select("sido, sigungu").eq("profile_id", job.matched_profile_id),
    getSingleWorkerRatingStats(job.matched_profile_id),
  ]);

  if (!requester || !accepter) {
    console.error("[solapi] 의뢰자 또는 수락자 프로필이 없습니다.");
    return;
  }

  const requesterProfile = requester as Profile;
  const accepterProfile = accepter as Profile;
  const label = displayLabel(accepterProfile.member_type, accepterProfile.company_name, accepterProfile.contact_name);
  const companyDisplay =
    accepterProfile.member_type === "freelancer" ? "개인 프리랜서" : accepterProfile.company_name;
  const phone = formatPhone(accepterProfile.phone);
  const ratingLine =
    workerStats.ratingCount > 0
      ? `별 ${formatStars5(workerStats.averageStars5)}개 (${formatScore10(workerStats.averageScore10)}점/10 · 누적 ${workerStats.totalScore}점) · 수행 ${workerStats.completedCount}건`
      : `미평가 · 수행 ${workerStats.completedCount}건`;
  const regionList = (accepterRegions ?? []) as Array<{ sido: string; sigungu: string }>;
  const activityAreas =
    regionList.length > 0
      ? regionList
          .slice(0, 3)
          .map((item) => `${shortSido(item.sido)} ${item.sigungu}`)
          .join(", ") + (regionList.length > 3 ? ` 외 ${regionList.length - 3}곳` : "")
      : accepterProfile.base_location;
  const workerProfileUrl = `${appBaseUrl()}/jobs/${jobId}/worker`;
  const jobDetailUrl = `${appBaseUrl()}/jobs/${jobId}`;
  const area = `${shortSido(job.sido)} ${job.sigungu}`;
  const buttonName =
    process.env.SOLAPI_MATCHED_BUTTON_NAME?.trim() || "작업자 증명사진·프로필 보기";
  const text = [
    "[누오서포트] 현장 의뢰 매칭이 성사되었습니다",
    "",
    `■ 의뢰업체 : ${companyDisplay}`,
    `■ 수락자 연락처 : ${phone}`,
    `■ 활동 지역 : ${activityAreas}`,
    `■ 현장 지역 : ${area}`,
    `■ 작업 유형 : ${job.work_type}`,
    `■ 평점/수행 : ${ratingLine}`,
    "",
    "아래 링크에서 매칭된 작업자의 등록 이미지·평점·프로필 상세를 바로 확인하실 수 있습니다.",
    workerProfileUrl,
  ].join("\n");

  await sendAlimtalk({
    to: requesterProfile.phone,
    text,
    templateId: process.env.SOLAPI_TPL_JOB_MATCHED,
    variables: {
      "#{업체명}": companyDisplay,
      "#{수락자}": label,
      "#{담당자}": accepterProfile.contact_name,
      "#{연락처}": phone,
      "#{평점}": ratingLine,
      "#{활동지역}": activityAreas,
      "#{지역}": area,
      "#{작업}": job.work_type,
      "#{프로필링크}": workerProfileUrl,
      "#{링크}": workerProfileUrl,
      "#{의뢰링크}": jobDetailUrl,
    },
    buttons: [
      {
        buttonType: "WL",
        buttonName,
        linkMo: workerProfileUrl,
        linkPc: workerProfileUrl,
      },
    ],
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
  const requesterCompany = requesterProfile?.member_type === "freelancer" ? "개인 프리랜서" : requesterProfile?.company_name;
  const variables = openTemplateVariables(typedJob, formatPhone(contactProfile.phone), requesterCompany);
  const text = [
    "[누오서포트] 의뢰 상태 안내",
    `■ 의뢰업체 : ${variables["#{의뢰업체}"]}`,
    `■ 의뢰자 연락처 : ${variables["#{연락처}"]}`,
    `■ 의뢰지역 : ${variables["#{의뢰지역}"]}`,
    `■ 작업희망일 : ${variables["#{업무희망일}"]}`,
    `■ 의뢰유형 : ${variables["#{의뢰유형}"]}`,
    `■ 의뢰내용 : ${variables["#{의뢰내용}"]}`,
    `■ 의뢰금액 : ${variables["#{의뢰금액}"]}`,
    "",
    `상태 변경: ${detail}`,
    "",
    jobLink(jobId),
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

/**
 * 작업자가 '작업희망'을 클릭했을 때 의뢰자에게 지원 알림을 발송합니다.
 * (알림톡 발송 실패 시에도 작업희망 지원 자체는 정상 유지됩니다.)
 */
export async function notifyJobApplied(jobId: string, applicantId: string) {
  const admin = createAdminClient();
  if (!admin) {
    console.info(`[solapi:dry-run] 작업희망 알림을 건너뜁니다. (job ${jobId})`);
    return;
  }

  const { data: job } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job) return;

  const [{ data: requester }, { data: applicant }, { data: applicantRegions }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", job.requester_id).maybeSingle(),
    admin.from("profiles").select("*").eq("id", applicantId).maybeSingle(),
    admin.from("profile_regions").select("sido, sigungu").eq("profile_id", applicantId),
  ]);

  if (!requester || !applicant) return;

  const requesterProfile = requester as Profile;
  const applicantProfile = applicant as Profile;
  const companyDisplay =
    applicantProfile.member_type === "freelancer" ? "개인 프리랜서" : applicantProfile.company_name;
  const label = displayLabel(
    applicantProfile.member_type,
    applicantProfile.company_name,
    applicantProfile.contact_name,
  );
  const regionList = (applicantRegions ?? []) as Array<{ sido: string; sigungu: string }>;
  const activityAreas =
    regionList.length > 0
      ? regionList
          .slice(0, 3)
          .map((item) => `${shortSido(item.sido)} ${item.sigungu}`)
          .join(", ") + (regionList.length > 3 ? ` 외 ${regionList.length - 3}곳` : "")
      : applicantProfile.base_location;
  const area = `${shortSido(job.sido)} ${job.sigungu}`;
  const detailUrl = jobLink(jobId);

  const text = [
    "[누오서포트] 새로운 작업희망자가 등록되었습니다",
    "",
    `희망자: ${companyDisplay} (${applicantProfile.contact_name})`,
    `활동 지역: ${activityAreas}`,
    `의뢰 지역: ${area}`,
    `의뢰 유형: ${job.work_type}`,
    "",
    "의뢰 목록이나 앱 알림에서 희망자 프로필 및 평점을 확인하고 매칭을 수락해 주세요.",
    detailUrl,
  ].join("\n");

  await sendAlimtalk({
    to: requesterProfile.phone,
    text,
    templateId: process.env.SOLAPI_TPL_JOB_APPLIED || process.env.SOLAPI_TPL_JOB_MATCHED,
    variables: {
      "#{업체명}": companyDisplay,
      "#{수락자}": label,
      "#{담당자}": applicantProfile.contact_name,
      "#{연락처}": formatPhone(applicantProfile.phone),
      "#{활동지역}": activityAreas,
      "#{지역}": area,
      "#{작업}": job.work_type,
      "#{링크}": detailUrl,
      "#{의뢰링크}": detailUrl,
    },
  });
}
