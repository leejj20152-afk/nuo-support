import "server-only";

import { JOB_DETAIL_BASE_URL } from "@/lib/alimtalk-templates";
import { formatBusinessNumber, formatPhone, formatVisit, shortSido } from "@/lib/format";
import { activityPurposeLabel } from "@/lib/points-constants";
import { sendPushToProfile } from "@/lib/push";
import { sendAlimtalk } from "@/lib/solapi";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActivityPurpose, Job, MatchingMember, MemberType, Profile } from "@/lib/types";

export type NotifyMode = "sent" | "dry_run" | "empty" | "skipped" | "failed" | "app_only" | "not_configured";

export type NotifyOpenedResult = {
  mode: NotifyMode;
  sentCount: number;
  dryRunCount: number;
  failedCount: number;
  /** 누오서포트 전용 알림톡 채널/템플릿 설정 누락·오류로 발송이 차단된 건수 */
  blockedCount?: number;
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
  return `${JOB_DETAIL_BASE_URL}${jobId}`;
}

function openTemplateVariables(
  job: Pick<Job, "id" | "sido" | "sigungu" | "visit_at" | "work_type" | "description" | "fee">,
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
    "#{작업희망일}": formatVisit(job.visit_at),
    "#{의뢰유형}": clip(job.work_type, 30) || "기타작업",
    "#{의뢰내용}": detail,
    "#{의뢰금액}": feeText,
    "#{의뢰번호}": job.id,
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
  let dryRunCount = 0;
  let sentCount = 0;
  let failedCount = 0;
  let blockedCount = 0;

  const sendPromises = members.map(async (member) => {
    try {
      return await sendAlimtalk({ to: member.phone, kind: "open", variables });
    } catch (sendErr) {
      console.error(`[notifications:sendAlimtalk] ${member.phone} 전송 실패:`, sendErr);
      return { ok: false, dryRun: false, reason: sendErr instanceof Error ? sendErr.message : "전송 오류", blocked: false };
    }
  });

  const results = await Promise.all(sendPromises);
  for (const res of results) {
    if (res.dryRun) dryRunCount += 1;
    else if (res.ok) sentCount += 1;
    else if (res.blocked) blockedCount += 1;
    else failedCount += 1;
  }

  const mode: NotifyMode =
    sentCount > 0
      ? "sent"
      : dryRunCount > 0
        ? "dry_run"
        : blockedCount > 0 && failedCount === 0
          ? "not_configured"
          : failedCount > 0 || blockedCount > 0
            ? "failed"
            : "empty";

  return { mode, sentCount, dryRunCount, failedCount, blockedCount };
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
  
  const requesterCompany =
    requesterProfile.member_type === "freelancer" ? "개인 프리랜서" : requesterProfile.company_name;

  const result = await sendAlimtalk({
    to: accepterProfile.phone,
    kind: "matched",
    variables: {
      "#{의뢰업체명}": clip(requesterCompany || "회원사", 50),
      "#{의뢰자전화번호}": formatPhone(requesterProfile.phone) || "연락처 없음",
      "#{의뢰자명}": requesterProfile.contact_name || "의뢰자",
      "#{작업희망자명}": accepterProfile.contact_name || "작업자",
      "#{의뢰번호}": jobId,
    },
  });
  if (!result.ok) console.error(`[solapi] 매칭 완료 알림 실패 (job ${jobId}): ${result.reason}`);
}

/**
 * 완료·취소 상태 알림은 카카오 승인 템플릿이 없어 서버 로그로만 남깁니다.
 */
async function notifyRequesterStatus(jobId: string, detail: string, contactProfileId: string) {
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
    `■ 작업희망일 : ${variables["#{작업희망일}"]}`,
    `■ 의뢰유형 : ${variables["#{의뢰유형}"]}`,
    `■ 의뢰내용 : ${variables["#{의뢰내용}"]}`,
    `■ 의뢰금액 : ${variables["#{의뢰금액}"]}`,
    "",
    `상태 변경: ${detail}`,
    "",
    `▶ 의뢰 상세: ${jobLink(jobId)}`,
  ].join("\n");

  console.info(`[solapi:dry-run] to=${(requesterProfile as Profile).phone} reason=상태 알림 템플릿 없음\n${text}`);
  return { dryRun: true as const };
}

export async function notifyJobCompleted(jobId: string, accepterId: string) {
  const [status] = await Promise.allSettled([
    notifyRequesterStatus(jobId, "작업이 완료되었습니다.", accepterId),
    pushJobCompletedToRequester(jobId, accepterId),
  ]);
  if (status.status === "rejected") {
    console.error(`[notifications:notifyJobCompleted] 상태 알림 실패 job=${jobId}`, status.reason);
  }
}

/**
 * 별점 평가가 열린(작업 완료 익일 12:00 KST) 미평가 의뢰의 의뢰자에게 평가 안내 푸시를 보냅니다.
 * claim_rating_reminders RPC가 발송 대상을 선점·기록하므로 같은 의뢰에는 한 번만 발송됩니다.
 */
export async function sendRatingOpenReminders() {
  const admin = createAdminClient();
  if (!admin) return { ok: false as const, message: "서비스 롤 키가 설정되지 않았습니다." };

  const { data, error } = await admin.rpc("claim_rating_reminders", { p_limit: 200, p_lookback_hours: 72 });
  if (error) {
    console.error(`[push:ratingOpen] 대상 선점 실패 (${error.message})`);
    return { ok: false as const, message: "평가 안내 대상을 조회하지 못했습니다." };
  }

  const targets = (data ?? []) as Array<{
    job_id: string;
    requester_id: string;
    sido: string;
    sigungu: string;
    work_type: string;
    worker_label: string;
  }>;
  let sent = 0;
  for (const target of targets) {
    try {
      const push = await sendPushToProfile(target.requester_id, {
        title: "별점 평가가 열렸습니다",
        body: `${shortSido(target.sido)} ${target.sigungu} ${target.work_type} 작업(${target.worker_label})의 별점 평가가 가능합니다.\n작업자 평가를 남겨 주세요.`,
        url: `/jobs/${target.job_id}#job-rating`,
        tag: `job-rating-open-${target.job_id}`,
      });
      if (push.mode === "sent") sent += 1;
      console.info(`[push:ratingOpen] job=${target.job_id} requester=${target.requester_id} mode=${push.mode} sent=${push.sentCount}`);
    } catch (err) {
      console.error(`[push:ratingOpen] 푸시 발송 실패 job=${target.job_id}:`, err);
    }
  }
  return { ok: true as const, claimed: targets.length, sent };
}

/** 작업자가 '작업 완료 보고'를 누르면 의뢰자 기기로 웹 푸시를 보냅니다. 실패해도 예외를 던지지 않습니다. */
async function pushJobCompletedToRequester(jobId: string, accepterId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) return;
    const [{ data: job }, { data: accepter }] = await Promise.all([
      admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle(),
      admin.from("profiles").select("member_type, company_name, contact_name").eq("id", accepterId).maybeSingle(),
    ]);
    if (!job?.requester_id) return;

    const company = accepter?.member_type === "freelancer" ? "개인 프리랜서" : accepter?.company_name;
    const worker = [company, accepter?.contact_name ? `(${accepter.contact_name})` : ""].filter(Boolean).join("") || "작업자";
    const push = await sendPushToProfile(job.requester_id, {
      title: "작업이 완료되었습니다",
      body: `${worker}님이 ${shortSido(job.sido)} ${job.sigungu} ${job.work_type} 작업을 완료했습니다.\n완료 내용을 확인하고 익일 정오부터 별점을 남겨 주세요.`,
      url: `/jobs/${jobId}`,
      tag: `job-completed-${jobId}`,
    });
    console.info(`[push:notifyJobCompleted] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}`);
  } catch (error) {
    console.error(`[push:notifyJobCompleted] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

export async function notifyJobCancelled(jobId: string, cancellerId: string, reason: string) {
  return notifyRequesterStatus(jobId, `수락이 취소되었습니다. 사유: ${reason}`, cancellerId);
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

  const applicantProfile = applicant as Profile;
  const companyDisplay =
    applicantProfile.member_type === "freelancer" ? "개인 프리랜서" : applicantProfile.company_name;
  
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

  const push = await sendPushToProfile(job.requester_id, {
    title: "새 작업희망자가 접수되었습니다",
    body: `${companyDisplay}(${applicantProfile.contact_name}) · ${area} ${job.work_type}\n희망자 프로필·평점을 확인하고 작업자를 선택해 주세요.`,
    url: `/jobs/${jobId}`,
    tag: `job-applied-${jobId}`,
  });
  console.info(
    `[push:notifyJobApplied] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}\n${text}`,
  );
}

export type PendingSignupPushInput = {
  userId: string;
  memberType: MemberType;
  activityPurpose: ActivityPurpose;
  companyName: string;
  contactName: string;
  businessNumber: string | null;
  phone: string;
  baseLocation: string;
  businessVerifyStatus: "verified" | "unverified" | "check_failed" | null;
};

function signupBusinessStatusLabel(input: PendingSignupPushInput) {
  if (input.memberType !== "company") return "사업자 검증 대상 아님";
  if (input.businessVerifyStatus === "verified") return "국세청 확인 완료";
  if (input.businessVerifyStatus === "check_failed") return "자동 조회 실패·수동 확인";
  if (input.businessVerifyStatus === "unverified") return "자동 조회 미설정·수동 확인";
  return "사업자 확인 기록 없음";
}

function pendingSignupPushBody(input: PendingSignupPushInput) {
  const who =
    input.memberType === "freelancer"
      ? `${input.contactName.trim() || "프리랜서"} · 프리랜서`
      : `${input.companyName.trim() || "업체"}(${input.contactName.trim() || "담당자"}) · 업체`;
  const businessLine =
    input.memberType === "company" && input.businessNumber
      ? `${formatBusinessNumber(input.businessNumber)} · ${signupBusinessStatusLabel(input)}`
      : signupBusinessStatusLabel(input);
  const place = input.baseLocation.trim() || "주소 없음";
  const phone = formatPhone(input.phone).trim() || "연락처 없음";
  return [
    `${who} · ${activityPurposeLabel(input.activityPurpose)}`,
    businessLine,
    `${place} · ${phone}`,
    "가입 승인 화면에서 확인해 주세요.",
  ].join("\n");
}

/**
 * 연대 가입 신청이 접수되면 해당 사업자의 최초 가입자에게만 웹 푸시를 보냅니다.
 * 구독이 없거나 발송이 실패해도 예외를 던지지 않습니다.
 */
export async function notifyOwnerOfCrewApplication(input: {
  ownerId: string;
  applicantId: string;
  applicantName: string;
  jobTitle: string;
  companyName: string;
  businessNumber: string;
}) {
  if (!input.ownerId || input.ownerId === input.applicantId) return;
  try {
    const who = input.applicantName.trim() || "신청자";
    const rank = input.jobTitle.trim() || "직급 미기재";
    const company = input.companyName.trim() || "소속 사업자";
    const business = formatBusinessNumber(input.businessNumber);
    const push = await sendPushToProfile(input.ownerId, {
      title: "연대 가입 신청",
      body: `${who} · ${rank}\n${company} · ${business}\n내 정보에서 승인 또는 해제를 진행해 주세요.`,
      url: "/me#crew-desk",
      tag: `crew-apply-${input.applicantId}`,
    });
    console.info(
      `[push:crewApply] applicant=${input.applicantId} owner=${input.ownerId} mode=${push.mode} sent=${push.sentCount}`,
    );
  } catch (error) {
    console.error(`[push:crewApply] 발송 실패 applicant=${input.applicantId} owner=${input.ownerId}:`, error);
  }
}

/**
 * 신규 가입이 접수되면 관리자(profiles.is_admin = true) 계정에만 웹 푸시를 보내고, 누르면 가입 승인 영역으로 이동합니다.
 * 연대(크루) 귀속 신청의 최초 가입자 알림(notifyOwnerOfCrewApplication)과는 별도 경로입니다.
 * 구독이 없거나 발송이 실패해도 예외를 던지지 않고 서버 로그로 원인을 남깁니다.
 */
export async function notifyAdminsOfPendingSignup(input: PendingSignupPushInput) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:signupPending] 관리자 푸시를 건너뜁니다. user=${input.userId}`);
      return;
    }

    const { data: admins, error } = await admin
      .from("profiles")
      .select("id")
      .eq("is_admin", true)
      .neq("id", input.userId);
    if (error) {
      console.error(`[push:signupPending] 관리자 조회 실패 (${error.message}) user=${input.userId}`);
      return;
    }

    const adminIds = [...new Set((admins ?? []).map((row) => row.id).filter((id): id is string => Boolean(id)))];
    if (adminIds.length === 0) {
      console.error(`[push:signupPending] is_admin 관리자 계정이 없어 푸시를 보내지 못했습니다. user=${input.userId}`);
      return;
    }

    const payload = {
      title: "신규 가입 승인 요청",
      body: pendingSignupPushBody(input),
      url: "/admin#member-approvals",
      tag: `signup-pending-${input.userId}`,
    };

    await Promise.all(
      adminIds.map(async (adminId) => {
        try {
          const push = await sendPushToProfile(adminId, payload);
          const line = `[push:signupPending] user=${input.userId} admin=${adminId} mode=${push.mode} sent=${push.sentCount}`;
          if (push.mode === "sent") console.info(line);
          else if (push.mode === "no_subscription") {
            console.warn(`${line} — 관리자 기기에 푸시 구독이 없습니다. 관리자 화면 또는 내 정보에서 '이 기기에서 알림 받기'를 켜 주세요.`);
          } else console.error(line);
        } catch (err) {
          console.error(`[push:signupPending] 발송 실패 user=${input.userId} admin=${adminId}:`, err);
        }
      }),
    );
  } catch (error) {
    console.error(`[push:signupPending] 관리자 푸시 처리 실패 user=${input.userId}:`, error);
  }
}

export async function notifyAdminsOfMemberReport(input: {
  reportId: string;
  reporterId: string;
  companyName: string;
  businessNumber: string;
  reason: string;
}) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:memberReport] 관리자 푸시를 건너뜁니다. report=${input.reportId}`);
      return;
    }

    const { data: admins, error } = await admin
      .from("profiles")
      .select("id")
      .eq("is_admin", true)
      .neq("id", input.reporterId);
    if (error) {
      console.error(`[push:memberReport] 관리자 조회 실패 (${error.message}) report=${input.reportId}`);
      return;
    }

    const adminIds = [...new Set((admins ?? []).map((row) => row.id).filter((id): id is string => Boolean(id)))];
    if (adminIds.length === 0) {
      console.info(`[push:memberReport] 관리자 계정이 없습니다. report=${input.reportId}`);
      return;
    }

    const summary = input.reason.replace(/\s+/g, " ").trim().slice(0, 80);
    const payload = {
      title: "불량회원 신고 접수",
      body: `${input.companyName}\n${formatBusinessNumber(input.businessNumber)}\n${summary}`,
      url: `/admin/reports#report-${input.reportId}`,
      tag: `member-report-${input.reportId}`,
    };

    await Promise.all(
      adminIds.map(async (adminId) => {
        try {
          const push = await sendPushToProfile(adminId, payload);
          console.info(
            `[push:memberReport] report=${input.reportId} admin=${adminId} mode=${push.mode} sent=${push.sentCount}`,
          );
        } catch (err) {
          console.error(`[push:memberReport] 발송 실패 report=${input.reportId} admin=${adminId}:`, err);
        }
      }),
    );
  } catch (error) {
    console.error(`[push:memberReport] 관리자 푸시 처리 실패 report=${input.reportId}:`, error);
  }
}
