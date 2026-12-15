import "server-only";

import { activityPurposeLabel } from "@/lib/activity-purpose";
import { formatBusinessNumber, formatPhone, formatVisit, shortSido } from "@/lib/format";
import { sendPushToProfile, sendPushToProfiles, type PushBroadcastResult } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActivityPurpose, Job, MatchingMember, MemberType, Profile } from "@/lib/types";

export type NotifyMode = "sent" | "empty" | "skipped" | "no_subscription" | "not_configured" | "failed";

export type NotifyOpenedResult = {
  mode: NotifyMode;
  /** 수신 대상(해당 지역 담당자) 회원 수 */
  targetCount: number;
  /** 기기 1대 이상으로 푸시가 발송된 회원 수 */
  sentCount: number;
  /** 알림 허용(푸시 구독)이 없어 받지 못한 회원 수 */
  noSubscriptionCount: number;
  /** 구독은 있었지만 발송에 실패한 회원 수 */
  failedCount: number;
};

function clip(text: string, max = 180) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function jobPath(jobId: string) {
  return `/jobs/${jobId}`;
}

export type JobOpenedReason = "new" | "reopened" | "fee_changed";

/**
 * 푸시 본문에 싣는 작업 내용 요약. 의뢰자가 실수로 적은 연락처·이메일은 잠금화면에 노출되지 않도록 가립니다.
 * (매장명·상세 주소는 의뢰 폼에서 비공개 입력을 안내하며, address_detail 은 푸시에 사용하지 않습니다.)
 */
function publicSnippet(text: string, max: number) {
  const masked = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "")
    .replace(/(?:\+82[\s-]?)?0\d{1,2}[\s-]?\d{3,4}[\s-]?\d{4}/g, "");
  return clip(masked, max);
}

/**
 * 지역 담당자에게 가는 '의뢰 열림' 푸시 양식.
 *   제목: 새 의뢰 · 부산 금정구            (재공개: 의뢰 재모집 · …, 금액 조정: 의뢰 금액 조정 · …)
 *   본문: 설치 · 희망 …(KST) · 280,000원
 *         작업 내용 요약(최대 60자)
 *         눌러서 상세 확인 후 작업희망을 신청하세요.
 *   이동: /jobs/{id} (로그인 전이면 /login?next=/jobs/{id} → 로그인 후 같은 의뢰 상세로 복귀)
 */
export function openedPushPayload(
  job: Pick<Job, "id" | "sido" | "sigungu" | "visit_at" | "work_type" | "description" | "fee">,
  reason: JobOpenedReason,
) {
  const region = `${shortSido(job.sido)} ${job.sigungu}`.trim();
  const feeText = typeof job.fee === "number" && job.fee > 0 ? `${job.fee.toLocaleString("ko-KR")}원` : "금액 협의";
  const detail = publicSnippet(job.description ?? "", 60);
  const prefix = reason === "reopened" ? "의뢰 재모집" : reason === "fee_changed" ? "의뢰 금액 조정" : "새 의뢰";
  // 가맹점 정보 보호: 업체명·연락처·상세주소는 푸시에 싣지 않고, 확인은 앱 상세 화면에서만 합니다.
  const visit = formatVisit(job.visit_at);
  const visitText = visit === "당일긴급" ? "당일긴급" : `희망 ${visit}`;
  const body = [
    `${clip(job.work_type, 30) || "기타작업"} · ${visitText} · ${feeText}`,
    ...(detail ? [detail] : []),
    "눌러서 상세 확인 후 작업희망을 신청하세요.",
  ].join("\n");
  return { title: `${prefix} · ${region}`, body, url: jobPath(job.id), tag: `job-open-${job.id}` };
}
function modeFromBroadcast(result: PushBroadcastResult): NotifyMode {
  if (result.mode === "sent") return "sent";
  if (result.mode === "empty") return result.targetCount === 0 ? "empty" : "skipped";
  return result.mode;
}

/**
 * 의뢰가 열렸을 때(신규 등록·매칭 취소 후 재공개·금액 조정) 해당 지역 담당자 전원에게 앱 푸시를 보냅니다.
 * - 인원 수 제한 없음, 수신 대상 0명이어도 예외 없이 "empty" 로 종료
 * - 어떤 실패도 던지지 않으므로 의뢰 등록/상태 변경 결과에 영향을 주지 않음
 * - 같은 의뢰·같은 사유의 중복 호출은 같은 회원에게 다시 보내지 않음
 */
export async function notifyJobOpened(
  job: Job,
  members: Pick<MatchingMember, "profile_id">[],
  reason: JobOpenedReason = "new",
): Promise<NotifyOpenedResult> {
  const none = (mode: NotifyMode, targetCount = 0): NotifyOpenedResult => ({
    mode,
    targetCount,
    sentCount: 0,
    noSubscriptionCount: 0,
    failedCount: 0,
  });
  try {
    const ids = members.map((member) => member.profile_id).filter((id) => id && id !== job.requester_id);
    if (ids.length === 0) return none("empty");

    const dedupeKey =
      reason === "fee_changed"
        ? `job-fee:${job.id}:${job.fee}`
        : reason === "reopened"
          ? `job-reopen:${job.id}:${job.last_cancelled_at ?? ""}`
          : `job-open:${job.id}`;
    const result = await sendPushToProfiles(ids, openedPushPayload(job, reason), {
      dedupeKey,
      logLabel: `jobOpened:${reason}:${job.id}`,
    });
    return {
      mode: modeFromBroadcast(result),
      targetCount: result.targetCount,
      sentCount: result.sentCount,
      noSubscriptionCount: result.noSubscriptionCount,
      failedCount: result.failedCount,
    };
  } catch (error) {
    console.error(`[notifications:notifyJobOpened] 푸시 발송 처리 실패 job=${job.id}:`, error);
    return none("failed", members.length);
  }
}

/** 의뢰자가 작업자를 선택(매칭 확정)하면 선택된 작업자에게 앱 푸시를 보냅니다. 실패해도 예외를 던지지 않습니다. */
export async function notifyJobMatched(jobId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobMatched] 서비스 롤 키가 없어 매칭 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }

    const { data: job, error: jobError } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
    if (jobError || !job || !job.matched_profile_id) {
      console.error(`[push:jobMatched] 대상 의뢰를 찾지 못했습니다. ${jobError?.message ?? jobId}`);
      return;
    }

    const { data: requester } = await admin.from("profiles").select("*").eq("id", job.requester_id).maybeSingle();
    if (!requester) {
      console.error(`[push:jobMatched] 의뢰자 프로필이 없습니다. job=${jobId}`);
      return;
    }
    const requesterProfile = requester as Profile;
    const requesterCompany =
      requesterProfile.member_type === "freelancer" ? "개인 프리랜서" : requesterProfile.company_name;
    const region = `${shortSido(job.sido)} ${job.sigungu}`.trim();

    const result = await sendPushToProfile(job.matched_profile_id, {
      title: "작업자로 선택되었습니다",
      body: `${clip(requesterCompany || "회원사", 50)}님이 작업자로 선택했습니다.\n${region} · ${clip(job.work_type, 30)}\n의뢰 상세에서 연락처를 확인하고 소통해 주세요.`,
      url: jobPath(jobId),
      tag: `job-matched-${jobId}`,
    });
    console.info(`[push:jobMatched] job=${jobId} worker=${job.matched_profile_id} mode=${result.mode} sent=${result.sentCount}`);
  } catch (error) {
    console.error(`[push:jobMatched] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

export async function notifyJobCompleted(jobId: string, accepterId: string) {
  await pushJobCompletedToRequester(jobId, accepterId);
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

/** 작업자가 수락을 취소하면 의뢰자에게 앱 푸시로 알립니다(의뢰는 다시 '요청중'으로 열립니다). 실패해도 던지지 않습니다. */
export async function notifyJobCancelled(jobId: string, cancellerId: string, reason: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobCancelled] 서비스 롤 키가 없어 취소 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }
    const [{ data: job }, { data: canceller }] = await Promise.all([
      admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle(),
      admin.from("profiles").select("member_type, company_name, contact_name").eq("id", cancellerId).maybeSingle(),
    ]);
    if (!job?.requester_id || job.requester_id === cancellerId) return;

    const company = canceller?.member_type === "freelancer" ? "개인 프리랜서" : canceller?.company_name;
    const worker = [company, canceller?.contact_name ? `(${canceller.contact_name})` : ""].filter(Boolean).join("") || "작업자";
    const result = await sendPushToProfile(job.requester_id, {
      title: "수락이 취소되었습니다",
      body: `${worker}님이 ${shortSido(job.sido)} ${job.sigungu} ${job.work_type} 작업 수락을 취소했습니다.\n사유: ${clip(reason, 80)}\n의뢰가 다시 요청중으로 열렸습니다.`,
      url: jobPath(jobId),
      tag: `job-cancelled-${jobId}`,
    });
    console.info(`[push:jobCancelled] job=${jobId} requester=${job.requester_id} mode=${result.mode} sent=${result.sentCount}`);
  } catch (error) {
    console.error(`[push:jobCancelled] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

/**
 * 작업자가 '작업희망'을 클릭했을 때 의뢰자에게 앱 푸시로 알립니다.
 * (푸시 발송 실패 시에도 작업희망 접수 자체는 정상 유지되며 예외를 던지지 않습니다.)
 */
export async function notifyJobApplied(jobId: string, applicantId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobApplied] 서비스 롤 키가 없어 작업희망 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }

    const { data: job } = await admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle();
    if (!job) return;

    const { data: applicant } = await admin.from("profiles").select("member_type, company_name, contact_name").eq("id", applicantId).maybeSingle();
    if (!applicant) return;

    const companyDisplay = applicant.member_type === "freelancer" ? "개인 프리랜서" : applicant.company_name;
    const area = `${shortSido(job.sido)} ${job.sigungu}`;
    const push = await sendPushToProfile(job.requester_id, {
      title: "새 작업희망자가 접수되었습니다",
      body: `${companyDisplay}(${applicant.contact_name}) · ${area} ${job.work_type}\n희망자 프로필·평점을 확인하고 작업자를 선택해 주세요.`,
      url: jobPath(jobId),
      tag: `job-applied-${jobId}-${applicantId}`,
    });
    console.info(`[push:notifyJobApplied] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}`);
  } catch (error) {
    console.error(`[push:notifyJobApplied] 푸시 발송 실패 job=${jobId}:`, error);
  }
}
/**
 * 의뢰자가 한 명을 선택해 매칭이 확정되면, 선정되지 않은 작업희망자들에게 매칭 마감 안내 푸시를 보냅니다.
 * - 선정된 작업자 본인은 제외하고, 같은 의뢰에 대한 중복 호출은 같은 회원에게 다시 보내지 않습니다.
 * - 누가 선정되었는지는 알리지 않으며, 어떤 실패도 던지지 않아 매칭 확정 결과에 영향을 주지 않습니다.
 */
export async function notifyJobNotSelected(jobId: string, applicantIds: string[], selectedId: string) {
  try {
    const ids = [...new Set(applicantIds)].filter((id) => id && id !== selectedId);
    if (ids.length === 0) return;
    const admin = createAdminClient();
    if (!admin) {
      console.info(`[push:jobNotSelected] 서비스 롤 키가 없어 미선정 푸시를 건너뜁니다. job=${jobId}`);
      return;
    }
    const { data: job } = await admin.from("jobs").select("sido, sigungu, work_type").eq("id", jobId).maybeSingle();
    if (!job) return;

    const result = await sendPushToProfiles(
      ids,
      {
        title: "매칭이 마감되었습니다",
        body: `지원하신 ${shortSido(job.sido)} ${job.sigungu} · ${clip(job.work_type, 30)} 의뢰는 다른 업체로 매칭이 확정되었습니다.\n이번에는 선정되지 않았습니다. 다음 의뢰에도 지원해 주세요.`,
        url: jobPath(jobId),
        tag: `job-not-selected-${jobId}`,
      },
      { dedupeKey: `job-not-selected:${jobId}:${selectedId}`, logLabel: `jobNotSelected:${jobId}` },
    );
    console.info(
      `[push:jobNotSelected] job=${jobId} target=${result.targetCount} sent=${result.sentCount} noSub=${result.noSubscriptionCount} failed=${result.failedCount}`,
    );
  } catch (error) {
    console.error(`[push:jobNotSelected] 푸시 발송 실패 job=${jobId}:`, error);
  }
}

/** 작업희망자가 지원을 취소하면 의뢰자에게 앱 푸시로 알립니다. 실패해도 취소 결과에 영향을 주지 않습니다. */
export async function notifyJobApplicationCancelled(jobId: string, applicantId: string) {
  try {
    const admin = createAdminClient();
    if (!admin) return;
    const [{ data: job }, { data: applicant }] = await Promise.all([
      admin.from("jobs").select("requester_id, sido, sigungu, work_type").eq("id", jobId).maybeSingle(),
      admin.from("profiles").select("member_type, company_name, contact_name").eq("id", applicantId).maybeSingle(),
    ]);
    if (!job?.requester_id || job.requester_id === applicantId) return;

    const company = applicant?.member_type === "freelancer" ? "개인 프리랜서" : applicant?.company_name;
    const who = [company, applicant?.contact_name ? `(${applicant.contact_name})` : ""].filter(Boolean).join("") || "작업희망자";
    const push = await sendPushToProfile(job.requester_id, {
      title: "작업희망이 취소되었습니다",
      body: `${who}님이 ${shortSido(job.sido)} ${job.sigungu} ${job.work_type} 작업희망을 취소했습니다.\n남은 작업희망자를 확인해 주세요.`,
      url: jobPath(jobId),
      tag: `job-app-cancelled-${jobId}-${applicantId}`,
    });
    console.info(`[push:applicationCancelled] job=${jobId} requester=${job.requester_id} mode=${push.mode} sent=${push.sentCount}`);
  } catch (error) {
    console.error(`[push:applicationCancelled] 푸시 발송 실패 job=${jobId}:`, error);
  }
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
