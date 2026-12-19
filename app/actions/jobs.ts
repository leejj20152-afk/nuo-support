"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isUrgentVisitAt, resolveJobRequestAtMs } from "@/lib/activity-schedule";
import { getRatingEligibility, nowKstIso } from "@/lib/kst";
import { findMatchingMembers } from "@/lib/matching";
import {
  notifyJobApplicationCancelled,
  notifyJobApplied,
  notifyJobCancelled,
  notifyJobCompleted,
  notifyJobMatched,
  notifyWorkerOfRatingReceived,
  notifyJobNotSelected,
  notifyJobOpened,
  type JobOpenedReason,
} from "@/lib/notifications";
import { REQUEST_SUBMISSION_LOCKED_MESSAGE } from "@/lib/request-lock";
import { isRequestSubmissionLocked } from "@/lib/service-settings";
import {
  RATING_MAX_SCORE,
  RATING_MIN_SCORE,
} from "@/lib/rating-utils";
import { getJobRatingsByJobIds, makeFallbackRatingReason } from "@/lib/ratings";
import { isServiceApproved } from "@/lib/member-access";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Job, MatchingMember } from "@/lib/types";
import { parseJob } from "@/lib/validators";

function isMissingColumnError(message?: string, code?: string) {
  return code === "42703" || code === "PGRST204" || Boolean(message?.includes("notified_count"));
}

/** 앱 푸시 수신 대상(해당 지역·푸시 수신 시간대 담당자, 의뢰자 본인 제외)을 찾습니다. 조회 실패는 빈 목록으로 처리해 의뢰 흐름을 막지 않습니다. */
async function findPushTargets(job: Pick<Job, "sido" | "sigungu" | "requester_id" | "visit_at" | "created_at">, urgentNow = false) {
  try {
    const useNow = urgentNow || isUrgentVisitAt(job.visit_at);
    const requestAtMs = useNow ? Date.now() : resolveJobRequestAtMs(job.visit_at, job.created_at);
    const matched = await findMatchingMembers(job.sido, job.sigungu, job.requester_id, requestAtMs);
    const members = matched.members.filter((member) => member.profile_id !== job.requester_id);
    return { members, skipped: matched.skipped };
  } catch (error) {
    console.error("[jobs:findPushTargets] 푸시 대상 조회 실패:", error);
    return { members: [] as MatchingMember[], skipped: true };
  }
}

/**
 * 의뢰 응답을 막지 않도록 응답 이후(after)에 해당 지역 담당자 전원에게 앱 푸시를 발송하고 발송 건수를 기록합니다.
 * notifyJobOpened 는 어떤 경우에도 예외를 던지지 않으며, 기록 실패도 의뢰 상태에 영향을 주지 않습니다.
 */
function schedulePushToRegion(job: Job, members: MatchingMember[], reason: JobOpenedReason) {
  if (members.length === 0) return;
  after(async () => {
    const result = await notifyJobOpened(job, members, reason);
    if (result.sentCount <= 0) return;
    try {
      const admin = createAdminClient();
      if (!admin) return;
      const base = reason === "new" ? 0 : job.notified_count ?? 0;
      const { error } = await admin
        .from("jobs")
        .update({ notified_count: base + result.sentCount })
        .eq("id", job.id);
      if (error) console.error(`[jobs:schedulePushToRegion] 발송 건수 기록 실패 (${error.message}) job=${job.id}`);
    } catch (error) {
      console.error(`[jobs:schedulePushToRegion] 발송 건수 기록 오류 job=${job.id}:`, error);
    }
  });
}
export async function createJob(input: {
  sido: string;
  sigungu: string;
  addressDetail?: string;
  workType: string;
  visitLocal: string;
  isUrgent?: boolean;
  description: string;
  feeDigits: string;
  vanCompany?: string;
  posProgram?: string;
}) {
  try {
    const session = await getSessionContext({ includeRegions: false });
    if (!session.user || !session.profile) {
      return { ok: false as const, code: "unauthenticated" as const, message: "로그인한 뒤 의뢰를 등록해 주세요." };
    }
    if (!isServiceApproved(session.profile)) {
      return { ok: false as const, code: "not_approved" as const, message: "승인된 회원만 의뢰를 등록할 수 있습니다." };
    }
    if (!session.profile.is_admin && (await isRequestSubmissionLocked())) {
      return {
        ok: false as const,
        code: "submission_locked" as const,
        message: REQUEST_SUBMISSION_LOCKED_MESSAGE,
      };
    }

    const parsed = parseJob(input);
    if (!parsed.ok) return { ok: false as const, code: "invalid" as const, message: parsed.message };

    const supabase = await createClient();
    const admin = createAdminClient();

    // 1) 의뢰를 먼저 저장합니다. 푸시 알림은 저장이 끝난 뒤에만 시도하므로 알림 오류가 의뢰 등록을 되돌리지 않습니다.
    const inserted = await insertJobRow(
      supabase,
      {
        requester_id: session.user.id,
        sido: parsed.value.sido,
        sigungu: parsed.value.sigungu,
        address_detail: parsed.value.addressDetail,
        work_type: parsed.value.workType,
        visit_at: parsed.value.visitAt,
        description: parsed.value.description,
        fee: parsed.value.fee,
        van_company: parsed.value.vanCompany,
        pos_program: parsed.value.posProgram,
        status: "open",
      },
      admin,
    );

    if (!inserted.ok) {
      const lockedMessage = inserted.error?.includes("request_submission_locked")
        ? REQUEST_SUBMISSION_LOCKED_MESSAGE
        : null;
      return {
        ok: false as const,
        code: lockedMessage ? ("submission_locked" as const) : ("insert_failed" as const),
        message:
          lockedMessage ??
          (inserted.error
            ? `의뢰를 등록하지 못했습니다 (${inserted.error}). 승인 상태를 확인해 주세요.`
            : "의뢰를 등록하지 못했습니다. 승인 상태를 확인해 주세요."),
      };
    }

    const job = inserted.job;

    // 2) 해당 지역 담당자 전원에게 앱 푸시(무료, 인원 제한 없음). 일반 의뢰는 희망 방문 일시, 당일긴급은 지금을 기준으로
    //    활동 요일·시간대를 대조합니다. 대상이 0명이어도 의뢰 등록은 정상 완료됩니다.
    const targets = await findPushTargets(job, parsed.value.isUrgent);
    schedulePushToRegion(job, targets.members, "new");

    revalidatePath("/");
    revalidatePath("/jobs");
    revalidatePath("/jobs/new");
    revalidatePath("/me");
    revalidatePath(`/jobs/${job.id}`);

    return {
      ok: true as const,
      id: job.id,
      targetCount: targets.members.length,
      mode: targets.skipped ? ("skipped" as const) : targets.members.length > 0 ? ("queued" as const) : ("empty" as const),
    };
  } catch (error) {
    console.error("[jobs:createJob] Unexpected error:", error);
    return {
      ok: false as const,
      code: "unexpected" as const,
      message: error instanceof Error ? error.message : "의뢰 등록 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }
}
async function insertJobRow(
  supabase: Awaited<ReturnType<typeof createClient>>,
  row: {
    requester_id: string;
    sido: string;
    sigungu: string;
    address_detail: string;
    work_type: string;
    visit_at: string;
    description: string;
    fee: number;
    van_company: string | null;
    pos_program: string | null;
    status: "open";
  },
  admin?: ReturnType<typeof createAdminClient>,
) {
  // 컬럼 미반영 DB 호환: 전체 → 밴 사/포스프로그램 제외 → 최소 컬럼 순으로 재시도
  const withoutRefs = Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== "van_company" && key !== "pos_program"),
  );
  const minimal = {
    requester_id: row.requester_id,
    sido: row.sido,
    sigungu: row.sigungu,
    address_detail: row.address_detail,
    work_type: row.work_type,
    visit_at: row.visit_at,
    description: row.description,
    fee: row.fee,
    status: row.status,
  };
  const payloads: Record<string, unknown>[] = [row, withoutRefs, minimal];

  async function attempt(client: NonNullable<typeof admin> | typeof supabase) {
    let lastError: { message: string; code?: string } | null = null;
    for (const payload of payloads) {
      const { data, error } = await client.from("jobs").insert(payload).select("*").single();
      if (!error && data) return { job: data as Job, error: null };
      lastError = error;
      if (!error || !isMissingColumnError(error.message, error.code)) break;
      console.warn(`[jobs:insertJobRow] column missing (${error.message}), retrying with fewer columns`);
    }
    return { job: null, error: lastError };
  }

  const userResult = await attempt(supabase);
  if (userResult.job) return { ok: true as const, job: userResult.job };

  // 사용자 클라이언트에서 RLS 등으로 실패 시 admin 클라이언트로 안전 폴백
  let error = userResult.error;
  if (admin) {
    console.warn(`[jobs:insertJobRow] User client insert failed (${error?.message}), trying admin client`);
    const adminResult = await attempt(admin);
    if (adminResult.job) return { ok: true as const, job: adminResult.job };
    error = adminResult.error ?? error;
  }

  console.error("[jobs:insertJobRow] Insert failed completely:", error);
  return { ok: false as const, error: error?.message };
}

async function ensureJobCompletedAt(jobId: string, workerId: string) {
  const admin = createAdminClient();
  const reader = admin ?? (await createClient());
  const { data: job } = await reader
    .from("jobs")
    .select("id, completed_at, status, matched_profile_id")
    .eq("id", jobId)
    .maybeSingle();

  if (job?.completed_at) return true;
  if (!admin) return false;
  if (!job || job.status !== "matched" || job.matched_profile_id !== workerId) return false;

  const { data: updatedRows, error } = await admin
    .from("jobs")
    .update({ completed_at: nowKstIso() })
    .eq("id", jobId)
    .eq("status", "matched")
    .eq("matched_profile_id", workerId)
    .is("completed_at", null)
    .select("id, completed_at");

  if (error) {
    console.error(`[jobs:completeJob] completed_at 보정 실패 job=${jobId}:`, error);
    return false;
  }
  return Boolean(updatedRows?.[0]?.completed_at);
}

export async function completeJob(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) {
    return { ok: false as const, message: "로그인한 뒤 완료할 수 있습니다." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_job", { p_job_id: jobId });
  if (error) {
    console.warn(`[jobs:completeJob] complete_job RPC 오류, 폴백 업데이트 시도 job=${jobId}:`, error);
    const admin = createAdminClient();
    if (!admin) {
      return { ok: false as const, message: "완료 처리 중 오류가 났습니다. 잠시 후 다시 시도해 주세요." };
    }
    const { data: updatedRows, error: updErr } = await admin
      .from("jobs")
      .update({ completed_at: nowKstIso() })
      .eq("id", jobId)
      .eq("status", "matched")
      .eq("matched_profile_id", session.user.id)
      .is("completed_at", null)
      .select("id");

    if (updErr) {
      return { ok: false as const, message: "완료 처리 중 오류가 났습니다. 잠시 후 다시 시도해 주세요." };
    }
    if (!updatedRows || updatedRows.length === 0) {
      return { ok: false as const, message: "수락한 본인만 진행 중인 작업을 완료할 수 있습니다." };
    }
  } else {
    const body = (data ?? {}) as { ok?: boolean; code?: string };
    if (!body.ok) {
      return { ok: false as const, message: "수락한 본인만 진행 중인 작업을 완료할 수 있습니다." };
    }
  }

  const completedAtRecorded = await ensureJobCompletedAt(jobId, session.user.id);
  if (!completedAtRecorded) {
    return { ok: false as const, message: "완료 시각을 기록하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  try {
    await notifyJobCompleted(jobId, session.user.id);
  } catch (notifyError) {
    console.error(`[jobs:completeJob] 완료 알림 실패 job=${jobId}:`, notifyError);
  }
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true as const, message: "작업을 완료했습니다." };
}

export async function cancelJob(jobId: string, reason: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) {
    return { ok: false as const, message: "로그인한 뒤 취소할 수 있습니다." };
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false as const, code: "bad_reason" as const, message: "취소 사유를 입력해 주세요." };
  }
  if (cleanReason.length > 500) {
    return { ok: false as const, code: "bad_reason" as const, message: "취소 사유는 500자 이내로 입력해 주세요." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_job", { p_job_id: jobId, p_reason: cleanReason });
  if (error) {
    return { ok: false as const, message: "취소 처리 중 오류가 났습니다. 잠시 후 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as { ok?: boolean; code?: string; sido?: string; sigungu?: string; requester_id?: string };
  if (body.code === "bad_reason") {
    return { ok: false as const, code: "bad_reason" as const, message: "취소 사유를 입력해 주세요." };
  }
  if (!body.ok || !body.sido || !body.sigungu || !body.requester_id) {
    return { ok: false as const, message: "수락한 본인만 완료 전 작업을 취소할 수 있습니다." };
  }

  // 재오픈 시 이전 매칭 라운드의 종료된 신청 기록과 완료 독촉 이력을 정리해 재모집 흐름이 깨끗하게 동작하도록 보강합니다.
  try {
    const admin = createAdminClient();
    if (admin) {
      await admin
        .from("job_applications")
        .delete()
        .eq("job_id", jobId)
        .in("status", ["selected", "rejected", "withdrawn"]);
      await admin
        .from("jobs")
        .update({
          completion_reminder_sent_at: null,
          completion_reminder_count: 0,
        })
        .eq("id", jobId);
    }
  } catch (cleanupErr) {
    console.warn(`[jobs:cancelJob] 재오픈 정리 보조 작업 건너뜀 job=${jobId}:`, cleanupErr);
  }

  // 취소는 이미 DB에 저장되었습니다. 이후 푸시 단계의 오류는 모두 격리해 취소 결과에 영향을 주지 않습니다.
  await notifyJobCancelled(jobId, session.user.id, cleanReason);
  const reopened = await reopenNotice(jobId, session.user.id);

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);
  const sentText =
    reopened.mode === "queued"
      ? `해당 지역 담당자 ${reopened.targetCount}명에게 앱 푸시 알림을 다시 보내고 있습니다.`
      : reopened.mode === "skipped"
        ? "알림 대상 조회에 실패해 푸시 알림은 보내지 못했습니다. 의뢰는 지역 목록에 공개됩니다."
        : "이 지역에 의뢰 요청시간에 활동하는 다른 승인 회원이 없어 푸시 알림은 보내지 않았습니다.";
  return { ok: true as const, message: `수락을 취소하고 의뢰를 다시 열었습니다. ${sentText}` };
}

/**
 * 매칭 취소로 다시 열린 의뢰를 해당 지역 담당자(취소한 작업자 및 의뢰자 본인 제외)에게 앱 푸시로 다시 알립니다. 무료이며 인원 제한이 없습니다.
 * 같은 취소 건에 대한 중복 호출은 같은 회원에게 다시 보내지 않습니다.
 */
async function reopenNotice(
  jobId: string,
  cancellerId: string,
): Promise<{ mode: "queued" | "empty" | "skipped"; targetCount: number }> {
  try {
    const admin = createAdminClient();
    if (!admin) return { mode: "skipped", targetCount: 0 };

    const { data: jobRow } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
    if (!jobRow) return { mode: "empty", targetCount: 0 };
    const job = jobRow as Job;

    const targets = await findPushTargets(job);
    if (targets.skipped) return { mode: "skipped", targetCount: 0 };
    const recipients = targets.members.filter(
      (member) => member.profile_id !== cancellerId && member.profile_id !== job.requester_id,
    );
    if (recipients.length === 0) return { mode: "empty", targetCount: 0 };

    schedulePushToRegion(job, recipients, "reopened");
    return { mode: "queued", targetCount: recipients.length };
  } catch (error) {
    console.error(`[jobs:reopenNotice] 재알림 처리 실패 job=${jobId}:`, error);
    return { mode: "skipped", targetCount: 0 };
  }
}
const FEE_RPC_REJECTIONS: Record<string, string> = {
  unauthenticated: "로그인한 뒤 금액을 조정할 수 있습니다.",
  bad_fee: "외주용역비는 1원 이상 1억 원 이하로 입력해 주세요.",
  not_found: "삭제되었거나 존재하지 않는 의뢰입니다.",
  forbidden: "본인이 등록한 의뢰만 금액을 조정할 수 있습니다.",
  not_open: "요청중 상태의 의뢰만 금액을 조정할 수 있습니다.",
};

/**
 * 의뢰자가 '요청중' 의뢰의 외주용역비를 조정합니다. 목록·상세 화면은 revalidate로 즉시 갱신됩니다.
 */
export async function updateJobFee(jobId: string, feeDigits: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: FEE_RPC_REJECTIONS.unauthenticated };
  }
  const digits = feeDigits.trim();
  if (!/^\d+$/.test(digits)) {
    return { ok: false as const, message: "외주용역비를 숫자로 입력해 주세요." };
  }
  const fee = Number(digits);
  if (!Number.isSafeInteger(fee) || fee <= 0 || fee > 100_000_000) {
    return { ok: false as const, message: FEE_RPC_REJECTIONS.bad_fee };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("update_job_fee", { p_job_id: jobId, p_fee: fee });

  let previousFee: number | null = null;
  if (!error && data) {
    const body = data as { ok?: boolean; code?: string; previous_fee?: number };
    if (!body.ok) {
      return {
        ok: false as const,
        message: FEE_RPC_REJECTIONS[body.code ?? ""] ?? "금액 조정 중 오류가 발생했습니다.",
      };
    }
    previousFee = typeof body.previous_fee === "number" ? body.previous_fee : null;
  } else {
    console.warn(`[jobs:updateJobFee] update_job_fee RPC failed (${error?.message}), using admin fallback`);
    const admin = createAdminClient();
    if (!admin) return { ok: false as const, message: "금액 조정 설정이 준비되지 않았습니다." };
    const { data: job } = await admin
      .from("jobs")
      .select("id, requester_id, status, completed_at, fee")
      .eq("id", jobId)
      .maybeSingle();
    if (!job) return { ok: false as const, message: FEE_RPC_REJECTIONS.not_found };
    if (job.requester_id !== session.user.id && !session.profile.is_admin) {
      return { ok: false as const, message: FEE_RPC_REJECTIONS.forbidden };
    }
    if (job.status !== "open" || job.completed_at) {
      return { ok: false as const, message: FEE_RPC_REJECTIONS.not_open };
    }
    const { data: updated, error: updErr } = await admin
      .from("jobs")
      .update({ fee })
      .eq("id", jobId)
      .eq("status", "open")
      .is("completed_at", null)
      .select("id");
    if (updErr || !updated || updated.length === 0) {
      return { ok: false as const, message: "금액 조정 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." };
    }
    previousFee = typeof job.fee === "number" ? job.fee : null;
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);
  return {
    ok: true as const,
    fee,
    previousFee,
    message: `의뢰 금액을 ${fee.toLocaleString()}원으로 조정했습니다.`,
  };
}

/**
 * 금액 조정 등으로 바뀐 의뢰 내용을 해당 지역 담당자 전원에게 앱 푸시로 다시 알립니다.
 * 무료이며 인원 제한이 없습니다. 같은 금액으로 반복 호출해도 같은 회원에게 다시 보내지 않습니다.
 */
export async function resendJobPush(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, code: "unauthenticated" as const, message: "로그인한 뒤 다시 시도해 주세요." };
  }
  if (!isServiceApproved(session.profile)) {
    return { ok: false as const, code: "not_approved" as const, message: "승인된 회원만 푸시 알림을 보낼 수 있습니다." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false as const, code: "service_unavailable" as const, message: "푸시 알림 서버 설정이 준비되지 않았습니다." };
  }

  const { data: jobRow } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
  const job = jobRow as Job | null;
  if (!job) {
    return { ok: false as const, code: "not_found" as const, message: "삭제되었거나 존재하지 않는 의뢰입니다." };
  }
  if (job.requester_id !== session.user.id) {
    return { ok: false as const, code: "forbidden" as const, message: "본인이 등록한 의뢰만 푸시 알림을 다시 보낼 수 있습니다." };
  }
  if (job.status !== "open" || job.completed_at) {
    return { ok: false as const, code: "not_open" as const, message: "요청중 상태의 의뢰만 푸시 알림을 다시 보낼 수 있습니다." };
  }

  const targets = await findPushTargets(job);
  if (targets.skipped) {
    return { ok: false as const, code: "service_unavailable" as const, message: "푸시 알림 대상 조회를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요." };
  }
  if (targets.members.length === 0) {
    return {
      ok: false as const,
      code: "no_recipients" as const,
      message: "지금 이 지역·요청시간에 푸시 알림을 받을 담당자가 없습니다.",
    };
  }

  schedulePushToRegion(job, targets.members, "fee_changed");

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);

  return {
    ok: true as const,
    targetCount: targets.members.length,
    message: `조정된 금액으로 해당 지역 담당자 ${targets.members.length}명에게 앱 푸시 알림을 보내고 있습니다.`,
  };
}
const APPLY_RPC_REJECTIONS: Record<
  string,
  { code: "unauthenticated" | "not_approved" | "not_found" | "not_open"; message: string }
> = {
  unauthenticated: { code: "unauthenticated", message: "로그인한 뒤 작업희망을 신청할 수 있습니다." },
  not_approved: { code: "not_approved", message: "승인된 회원만 작업을 희망할 수 있습니다." },
  not_found: { code: "not_found", message: "삭제되었거나 존재하지 않는 의뢰입니다." },
  not_open: { code: "not_open", message: "요청중 상태의 의뢰만 작업을 희망할 수 있습니다." },
};

/** 알림 실패가 이미 저장된 작업희망 접수 결과를 오류로 바꾸지 않도록 격리합니다. */
async function notifyRequesterOfApplication(jobId: string, applicantId: string) {
  try {
    await notifyJobApplied(jobId, applicantId);
  } catch (error) {
    console.error(`[jobs:applyForJob] 의뢰자 알림 실패 job=${jobId}:`, error);
  }
}

/**
 * '요청중(open)' 의뢰 박스의 '작업희망' 버튼 클릭 액션.
 * - 클릭한 회원 ID(session.user.id)와 의뢰 등록자 ID(job.requester_id)가 같으면 즉시 중단하고
 *   '의뢰자는 작업을 희망할 수 없습니다.' 모달 코드를 반환합니다.
 * - 본인이 아닌 승인 회원이 클릭하면 job_applications 레코드를 생성하고 의뢰자에게 알림을 발송합니다.
 */
export async function applyForJob(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return {
      ok: false as const,
      code: "unauthenticated" as const,
      message: "로그인한 뒤 작업희망을 신청할 수 있습니다.",
    };
  }

  const admin = createAdminClient();
  const supabase = await createClient();
  const reader = admin ?? supabase;

  const { data: targetJob } = await reader
    .from("jobs")
    .select("id, requester_id, status, completed_at")
    .eq("id", jobId)
    .maybeSingle();

  if (!targetJob) {
    return {
      ok: false as const,
      code: "not_found" as const,
      message: "삭제되었거나 존재하지 않는 의뢰입니다.",
    };
  }

  // 핵심 검증: 의뢰자 본인이 '작업희망' 클릭 시 지원 생성 즉시 중단
  if (targetJob.requester_id === session.user.id) {
    return {
      ok: false as const,
      code: "requester_cannot_apply" as const,
      message: "의뢰자는 작업을 희망할 수 없습니다.",
    };
  }

  if (!isServiceApproved(session.profile)) {
    return {
      ok: false as const,
      code: "not_approved" as const,
      message: "승인된 회원만 작업을 희망할 수 있습니다.",
    };
  }

  if (targetJob.status !== "open" || targetJob.completed_at) {
    return {
      ok: false as const,
      code: "not_open" as const,
      message: "요청중 상태의 의뢰만 작업을 희망할 수 있습니다.",
    };
  }

  // 1차: DB RPC(apply_for_job) 실행
  const { data: rpcData, error: rpcError } = await supabase.rpc("apply_for_job", {
    p_job_id: jobId,
  });

  if (rpcError) {
    console.warn(`[jobs:applyForJob] apply_for_job RPC failed (falling back to direct insert):`, rpcError);
  }

  if (!rpcError && rpcData) {
    const body = rpcData as { ok?: boolean; code?: string };
    if (body.code === "requester_cannot_apply") {
      return {
        ok: false as const,
        code: "requester_cannot_apply" as const,
        message: "의뢰자는 작업을 희망할 수 없습니다.",
      };
    }
    if (body.ok) {
      let already = body.code === "already_applied";
      // 재모집(open) 의뢰인데 이전 라운드에서 rejected/withdrawn 상태 행이 남아 already_applied로 판정된 경우 pending으로 복원합니다.
      if (already && admin) {
        const { data: prevApp } = await admin
          .from("job_applications")
          .select("id, status")
          .eq("job_id", jobId)
          .eq("applicant_id", session.user.id)
          .maybeSingle();
        if (prevApp && prevApp.status !== "pending") {
          const { error: reviveErr } = await admin
            .from("job_applications")
            .update({ status: "pending", created_at: nowKstIso() })
            .eq("id", prevApp.id);
          if (!reviveErr) {
            already = false;
          }
        }
      }
      if (!already) {
        await notifyRequesterOfApplication(jobId, session.user.id);
      }

      revalidatePath("/");
      revalidatePath("/jobs");
      revalidatePath("/me");
      revalidatePath(`/jobs/${jobId}`);

      return {
        ok: true as const,
        code: already ? ("already_applied" as const) : ("applied" as const),
        message: already
          ? "이미 작업희망을 신청한 의뢰입니다."
          : "작업희망이 접수되었습니다.",
      };
    }

    console.warn(`[jobs:applyForJob] RPC returned not ok:`, body);
    const rejection = APPLY_RPC_REJECTIONS[body.code ?? ""];
    return {
      ok: false as const,
      code: rejection?.code ?? ("error" as const),
      message: rejection?.message ?? "작업희망 접수 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  // 2차 폴백: RPC 미반영 환경에서 서비스 롤 또는 일반 클라이언트로 job_applications 직접 기록
  const writer = admin ?? supabase;
  const { data: existing } = await writer
    .from("job_applications")
    .select("id, status")
    .eq("job_id", jobId)
    .eq("applicant_id", session.user.id)
    .maybeSingle();

  if (existing?.id) {
    if (existing.status === "pending") {
      return {
        ok: true as const,
        code: "already_applied" as const,
        message: "이미 작업희망을 신청한 의뢰입니다.",
      };
    }
    const { error: reviveErr } = await writer
      .from("job_applications")
      .update({ status: "pending", created_at: nowKstIso() })
      .eq("id", existing.id);
    if (!reviveErr) {
      await notifyRequesterOfApplication(jobId, session.user.id);
      revalidatePath("/");
      revalidatePath("/jobs");
      revalidatePath("/me");
      revalidatePath(`/jobs/${jobId}`);
      return {
        ok: true as const,
        code: "applied" as const,
        message: "작업희망이 접수되었습니다.",
      };
    }
  }

  const { error: insertErr } = await writer.from("job_applications").insert({
    job_id: jobId,
    applicant_id: session.user.id,
    status: "pending",
  });

  if (insertErr) {
    if (insertErr.code === "23505") {
      return {
        ok: true as const,
        code: "already_applied" as const,
        message: "이미 작업희망을 신청한 의뢰입니다.",
      };
    }
    console.error(`[jobs:applyForJob] job_applications direct insert error:`, insertErr);
    if (insertErr.code === "42P01" || insertErr.code === "PGRST205") {
      return {
        ok: false as const,
        code: "error" as const,
        message: "작업희망 테이블이 데이터베이스에 준비되지 않았습니다. 관리자에게 문의해 주세요.",
      };
    }
    if (insertErr.code === "42501") {
      return {
        ok: false as const,
        code: "error" as const,
        message: "작업희망 저장 권한이 데이터베이스에 설정되지 않았습니다. 관리자에게 문의해 주세요.",
      };
    }
    return {
      ok: false as const,
      code: "error" as const,
      message: "작업희망 접수 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  await notifyRequesterOfApplication(jobId, session.user.id);
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);

  return {
    ok: true as const,
    code: "applied" as const,
    message: "작업희망이 접수되었습니다.",
  };
}

const CANCEL_APPLICATION_REJECTIONS: Record<string, string> = {
  unauthenticated: "로그인한 뒤 작업희망을 취소할 수 있습니다.",
  not_approved: "승인된 회원만 작업희망을 취소할 수 있습니다.",
  not_found: "삭제되었거나 존재하지 않는 의뢰입니다.",
  not_applied: "작업희망을 신청한 내역이 없습니다.",
  not_open: "이미 매칭되었거나 완료·마감된 의뢰는 작업희망을 취소할 수 없습니다. 선정된 경우 의뢰 상세의 '수락 취소'를 이용해 주세요.",
  not_pending: "이미 처리된 작업희망은 취소할 수 없습니다.",
};

/**
 * 작업희망자가 본인의 '대기(pending)' 지원을 취소합니다.
 * - 로그인·승인 회원, 본인 지원, 의뢰 open(모집중) 상태를 모두 서버에서 검증합니다.
 * - 매칭 확정(selected)·마감된 의뢰는 취소할 수 없으며, 선정 후 취소는 기존 '수락 취소' 흐름을 사용합니다.
 * - 취소하면 지원 기록(job_applications)을 삭제하므로 의뢰자 선택 리스트에서 즉시 빠지고 다시 지원할 수 있습니다.
 */
export async function cancelJobApplication(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, code: "unauthenticated" as const, message: CANCEL_APPLICATION_REJECTIONS.unauthenticated };
  }
  if (!isServiceApproved(session.profile)) {
    return { ok: false as const, code: "not_approved" as const, message: CANCEL_APPLICATION_REJECTIONS.not_approved };
  }

  const supabase = await createClient();
  const { data: rpcData, error: rpcError } = await supabase.rpc("cancel_job_application", { p_job_id: jobId });

  let code: string;
  if (!rpcError && rpcData) {
    const body = rpcData as { ok?: boolean; code?: string };
    code = body.ok ? "cancelled" : (body.code ?? "error");
  } else {
    // DB 함수가 아직 반영되지 않은 환경: 서비스 롤로 같은 조건을 확인한 뒤 '대기' 지원만 삭제합니다.
    if (rpcError) console.warn(`[jobs:cancelJobApplication] cancel_job_application RPC failed (falling back):`, rpcError);
    const admin = createAdminClient();
    if (!admin) {
      return { ok: false as const, code: "error" as const, message: "작업희망 취소 설정이 준비되지 않았습니다. 관리자에게 문의해 주세요." };
    }
    const { data: job } = await admin.from("jobs").select("id, status, completed_at").eq("id", jobId).maybeSingle();
    const { data: app } = await admin
      .from("job_applications")
      .select("id, status")
      .eq("job_id", jobId)
      .eq("applicant_id", session.user.id)
      .maybeSingle();
    if (!job) code = "not_found";
    else if (!app) code = "not_applied";
    else if (job.status !== "open" || job.completed_at) code = "not_open";
    else if (app.status !== "pending") code = "not_pending";
    else {
      const { data: removed, error: delError } = await admin
        .from("job_applications")
        .delete()
        .eq("id", app.id)
        .eq("status", "pending")
        .select("id");
      if (delError) {
        console.error(`[jobs:cancelJobApplication] 삭제 실패 job=${jobId}:`, delError);
        code = "error";
      } else {
        code = removed && removed.length > 0 ? "cancelled" : "not_pending";
      }
    }
  }

  if (code !== "cancelled") {
    return {
      ok: false as const,
      code: "rejected" as const,
      message: CANCEL_APPLICATION_REJECTIONS[code] ?? "작업희망 취소 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  // 취소는 이미 저장되었습니다. 의뢰자 안내 푸시의 실패는 취소 결과에 영향을 주지 않습니다.
  try {
    await notifyJobApplicationCancelled(jobId, session.user.id);
  } catch (error) {
    console.error(`[jobs:cancelJobApplication] 의뢰자 알림 실패 job=${jobId}:`, error);
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true as const, code: "cancelled" as const, message: "작업희망을 취소했습니다. 의뢰가 모집 중이면 다시 신청할 수 있습니다." };
}
/**
 * 의뢰자가 작업희망자 목록에서 작업자를 선정해 최종 매칭('진행중')으로 확정합니다.
 */
export async function selectJobApplicant(jobId: string, applicantId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 뒤 다시 시도해 주세요." };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const reader = admin ?? supabase;

  // 1) 매칭 확정 전 대기(pending) 중인 미선정 후보 지원자 ID를 1차 확보합니다.
  const notSelectedSet = new Set<string>();
  try {
    const { data: pendingRows } = await reader
      .from("job_applications")
      .select("applicant_id")
      .eq("job_id", jobId)
      .eq("status", "pending")
      .neq("applicant_id", applicantId);
    for (const row of pendingRows ?? []) {
      const id = (row as { applicant_id?: string }).applicant_id?.trim();
      if (id && id !== applicantId) notSelectedSet.add(id);
    }
  } catch (error) {
    console.error(`[jobs:selectJobApplicant] 미선정 지원자 사전 조회 실패 job=${jobId}:`, error);
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc("select_job_applicant", {
    p_job_id: jobId,
    p_applicant_id: applicantId,
  });

  if (rpcError) {
    console.warn(`[jobs:selectJobApplicant] select_job_applicant RPC failed (falling back):`, rpcError);
  }

  if (!rpcError && rpcData) {
    const body = rpcData as {
      ok?: boolean;
      code?: string;
      rejected_applicant_ids?: string[] | null;
    };
    if (!body.ok) {
      return { ok: false as const, message: "작업희망자 매칭 확정에 실패했습니다." };
    }
    for (const rejectedId of body.rejected_applicant_ids ?? []) {
      const id = rejectedId?.trim();
      if (id && id !== applicantId) notSelectedSet.add(id);
    }
  } else {
    if (!admin) {
      return { ok: false as const, message: "매칭 처리 설정이 준비되지 않았습니다." };
    }
    const { data: job } = await admin
      .from("jobs")
      .select("id, requester_id, status, completed_at")
      .eq("id", jobId)
      .maybeSingle();

    if (!job || (!session.profile.is_admin && job.requester_id !== session.user.id)) {
      return { ok: false as const, message: "의뢰 등록자 본인만 작업희망자를 선택할 수 있습니다." };
    }
    if (job.status !== "open" || job.completed_at) {
      return { ok: false as const, message: "이미 매칭되었거나 완료된 의뢰입니다." };
    }

    const { data: applicantProfile } = await admin
      .from("profiles")
      .select("id, status, base_location")
      .eq("id", applicantId)
      .maybeSingle();

    if (
      !applicantProfile ||
      applicantProfile.status !== "approved" ||
      applicantProfile.base_location === "탈퇴회원"
    ) {
      return { ok: false as const, message: "선택한 작업희망자는 현재 매칭 가능한 승인 상태가 아닙니다." };
    }

    const { data: application } = await admin
      .from("job_applications")
      .select("id")
      .eq("job_id", jobId)
      .eq("applicant_id", applicantId)
      .eq("status", "pending")
      .maybeSingle();

    if (!application) {
      return { ok: false as const, message: "작업희망을 신청한 회원만 매칭할 수 있습니다." };
    }

    const matchedIso = nowKstIso();
    let { data: updatedRows, error: updErr } = await admin
      .from("jobs")
      .update({
        status: "matched",
        matched_profile_id: applicantId,
        matched_at: matchedIso,
        completion_reminder_sent_at: null,
        completion_reminder_count: 0,
      })
      .eq("id", jobId)
      .eq("status", "open")
      .select("id");

    if (updErr && (updErr.code === "42703" || updErr.code === "PGRST204")) {
      const retry = await admin
        .from("jobs")
        .update({
          status: "matched",
          matched_profile_id: applicantId,
          matched_at: matchedIso,
        })
        .eq("id", jobId)
        .eq("status", "open")
        .select("id");
      updatedRows = retry.data;
      updErr = retry.error;
    }

    if (updErr) {
      return { ok: false as const, message: "매칭 상태 저장 중 오류가 발생했습니다." };
    }
    if (!updatedRows || updatedRows.length === 0) {
      return { ok: false as const, message: "이미 매칭되었거나 완료된 의뢰입니다." };
    }

    await admin
      .from("job_applications")
      .update({ status: "selected" })
      .eq("job_id", jobId)
      .eq("applicant_id", applicantId);

    const { data: rejectedRows } = await admin
      .from("job_applications")
      .update({ status: "rejected" })
      .eq("job_id", jobId)
      .eq("status", "pending")
      .neq("applicant_id", applicantId)
      .select("applicant_id");

    for (const row of rejectedRows ?? []) {
      const id = (row as { applicant_id?: string }).applicant_id?.trim();
      if (id && id !== applicantId) notSelectedSet.add(id);
    }
  }

  // 2) 매칭 확정 직후 rejected 상태인 지원자까지 합집합으로 재확인해, 매칭 직전 동시 지원한 작업희망자도 누락 없이 알림을 받도록 합니다.
  try {
    const { data: rejectedRows } = await reader
      .from("job_applications")
      .select("applicant_id")
      .eq("job_id", jobId)
      .eq("status", "rejected")
      .neq("applicant_id", applicantId);
    for (const row of rejectedRows ?? []) {
      const id = (row as { applicant_id?: string }).applicant_id?.trim();
      if (id && id !== applicantId) notSelectedSet.add(id);
    }
  } catch (error) {
    console.warn(`[jobs:selectJobApplicant] 미선정 지원자 사후 보완 조회 건너뜀 job=${jobId}:`, error);
  }

  const notSelectedIds = [...notSelectedSet];

  // 3) 선정된 작업자 푸시와 미선정 지원자 푸시를 모두 확실히 발송합니다(각각 오류 격리, 서버리스 조기 종료로 인한 누락 방지).
  await Promise.allSettled([
    notifyJobMatched(jobId, applicantId),
    notSelectedIds.length > 0
      ? notifyJobNotSelected(jobId, notSelectedIds, applicantId)
      : Promise.resolve(),
  ]);

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);

  return { ok: true as const, message: "선택한 작업희망자와 최종 매칭이 확정되었습니다." };
}

/**
 * 의뢰자 전용 의뢰 취소 및 앱 의뢰박스 완전 삭제 액션.
 * - 본인이 등록한 '요청중(open, 매칭 전)' 상태 의뢰만 취소(완전 삭제)할 수 있습니다.
 * - 매칭되어 '진행중(matched)'이거나 '작업완료(completed)'된 의뢰는 일방 삭제가 차단됩니다.
 * - 삭제 시 하위 지원 레코드(job_applications)를 함께 제거하고, jobs 행을 물리 삭제하여
 *   홈·지역·내 활동 등 앱 내 모든 의뢰박스 목록에서 즉시 완전히 사라집니다.
 */
export async function deleteRequesterJob(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return {
      ok: false as const,
      code: "unauthenticated" as const,
      message: "로그인한 뒤 취소할 수 있습니다.",
    };
  }

  const admin = createAdminClient();
  const supabase = await createClient();
  const reader = admin ?? supabase;

  const { data: job, error: jobErr } = await reader
    .from("jobs")
    .select("id, requester_id, status, completed_at")
    .eq("id", jobId)
    .maybeSingle();

  if (jobErr) {
    console.error(`[jobs:deleteRequesterJob] Select job failed:`, jobErr);
    return {
      ok: false as const,
      code: "error" as const,
      message: "의뢰 정보를 확인하는 중 오류가 발생했습니다.",
    };
  }

  if (!job) {
    return {
      ok: false as const,
      code: "not_found" as const,
      message: "이미 삭제되었거나 존재하지 않는 의뢰입니다.",
    };
  }

  if (job.requester_id !== session.user.id && !session.profile.is_admin) {
    return {
      ok: false as const,
      code: "forbidden" as const,
      message: "본인이 등록한 의뢰만 취소·삭제할 수 있습니다.",
    };
  }

  if (job.status !== "open" || job.completed_at) {
    return {
      ok: false as const,
      code: "cannot_cancel_matched" as const,
      message:
        job.completed_at || job.status === "completed"
          ? "이미 작업완료 처리된 의뢰는 삭제할 수 없습니다."
          : "작업자와 매칭되어 '진행중'인 의뢰는 일방 삭제할 수 없습니다. 매칭된 작업자와 먼저 협의해 주세요.",
    };
  }

  // 1차: delete_requester_job RPC 호출
  const { data: rpcData, error: rpcError } = await supabase.rpc("delete_requester_job", {
    p_job_id: jobId,
  });

  let deleted = false;
  if (rpcError) {
     console.error(`[jobs:deleteRequesterJob] RPC failed:`, rpcError);
  }
  if (!rpcError && rpcData) {
    const body = rpcData as { ok?: boolean; code?: string };
    if (body.ok) {
      deleted = true;
    } else if (body.code === "cannot_cancel_matched") {
      return {
        ok: false as const,
        code: "cannot_cancel_matched" as const,
        message: "작업자와 매칭되어 '진행중'인 의뢰는 일방 삭제할 수 없습니다. 매칭된 작업자와 먼저 협의해 주세요.",
      };
    } else if (body.code === "not_found") {
       return {
         ok: false as const,
         code: "not_found" as const,
         message: "이미 삭제되었거나 존재하지 않는 의뢰입니다.",
       };
    }
  }

  // 2차 폴백: 서비스 롤로 하위 지원 레코드 및 jobs 행 직접 물리 삭제
  if (!deleted) {
    if (!admin) {
      console.warn(`[jobs:deleteRequesterJob] Fallback failed: no admin client for job ${jobId}`);
      return {
        ok: false as const,
        code: "error" as const,
        message: "의뢰 삭제를 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.",
      };
    }

    // 연관 job_applications 고아 레코드 방지 정리 (테이블 미생성 환경 오류는 무시)
    try {
      await admin.from("job_applications").delete().eq("job_id", jobId);
    } catch {
      // ignore
    }

    const { data: checkDeleted, error: delErr } = await admin
      .from("jobs")
      .delete()
      .eq("id", jobId)
      .eq("status", "open")
      .select("id");

    if (delErr) {
      console.error(`[jobs:deleteRequesterJob] Fallback delete failed:`, delErr);
      return {
        ok: false as const,
        code: "error" as const,
        message: "의뢰 삭제 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
      };
    }
    
    if (!checkDeleted || checkDeleted.length === 0) {
      // 삭제 실패 (예: 외래키 얽힘, 삭제 권한 등 문제로 행이 반환되지 않음)
      console.warn(`[jobs:deleteRequesterJob] deletion affected 0 rows for job ${jobId}`);
      return {
        ok: false as const,
        code: "error" as const,
        message: "진행 중인 결제나 수락 기록 때문에 지금은 의뢰를 완전히 삭제할 수 없습니다. 관리자에게 문의해 주세요.",
      };
    }
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);

  return {
    ok: true as const,
    code: "deleted" as const,
    message: "의뢰가 취소되어 앱 목록에서 완전히 삭제되었습니다.",
  };
}

/**
 * 작업 완료 건에 대한 의뢰자의 별점 평가 제출 액션.
 * - 별 5개 = 총 10점 만점, 별 반 개(0.5개) = 1점 단위 (1 ~ 10 정수)
 * - 한국시간(KST, Asia/Seoul) 기준 작업 완료 다음 날 12:00:00 정오부터만 평가 가능
 */
export async function submitJobRating(jobId: string, rawScore: number) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return {
      ok: false as const,
      code: "unauthenticated" as const,
      message: "로그인한 뒤 평가할 수 있습니다.",
    };
  }

  const score = Math.trunc(Number(rawScore));
  if (!Number.isInteger(score) || score < RATING_MIN_SCORE || score > RATING_MAX_SCORE) {
    return {
      ok: false as const,
      code: "invalid_score" as const,
      message: "별 반 개(1점)부터 별 다섯 개(10점) 사이에서 점수를 선택해 주세요.",
    };
  }

  const admin = createAdminClient();
  const supabase = await createClient();
  const reader = admin ?? supabase;

  const { data: job } = await reader
    .from("jobs")
    .select("id, requester_id, matched_profile_id, status, completed_at")
    .eq("id", jobId)
    .maybeSingle();

  if (!job) {
    return {
      ok: false as const,
      code: "not_found" as const,
      message: "존재하지 않는 의뢰입니다.",
    };
  }

  if (job.requester_id !== session.user.id) {
    return {
      ok: false as const,
      code: "forbidden" as const,
      message: "의뢰를 등록한 본인만 작업자를 평가할 수 있습니다.",
    };
  }

  if (!job.completed_at || !job.matched_profile_id || job.status === "cancelled") {
    return {
      ok: false as const,
      code: "not_completed" as const,
      message: "작업이 완료된 의뢰만 평가할 수 있습니다.",
    };
  }

  // KST(Asia/Seoul) 기준 익일 12:00:00 오픈 시각 서버 재검증
  const eligibility = getRatingEligibility(job.completed_at, Date.now());
  if (!eligibility.canRate) {
    return {
      ok: false as const,
      code: "too_early" as const,
      openAtLabel: eligibility.openAtLabel,
      message: "작업 완료 후 안정성 확인을 위해 익일 12:00부터 평가할 수 있습니다.",
    };
  }

  // 이미 평가했는지 사전 확인
  const existingMap = await getJobRatingsByJobIds([jobId]);
  if (existingMap.has(jobId)) {
    return {
      ok: false as const,
      code: "already_rated" as const,
      message: "이미 별점 평가가 완료된 의뢰입니다.",
    };
  }

  // 1차: DB RPC(submit_job_rating) 호출
  const { data: rpcData, error: rpcError } = await supabase.rpc("submit_job_rating", {
    p_job_id: jobId,
    p_score: score,
  });

  const rpcBody = !rpcError && rpcData ? (rpcData as { ok?: boolean; code?: string }) : null;
  // 구버전 DB RPC가 '완료 후 24시간 경과(오전 완료 건의 익일 오전)'를 익일 12:00 이전이라는 이유로 too_early로 거절하면 서비스 롤 직접 저장으로 폴백합니다.
  const shouldFallbackFromRpc =
    Boolean(rpcError) || !rpcBody || (!rpcBody.ok && rpcBody.code === "too_early" && eligibility.canRate);

  if (!shouldFallbackFromRpc && rpcBody) {
    if (!rpcBody.ok) {
      if (rpcBody.code === "already_rated") {
        return {
          ok: false as const,
          code: "already_rated" as const,
          message: "이미 별점 평가가 완료된 의뢰입니다.",
        };
      }
      return {
        ok: false as const,
        code: "error" as const,
        message: "평가 저장 중 오류가 발생했습니다.",
      };
    }
  } else {
    // 2차 폴백: 마이그레이션 실행 전 환경에서도 즉시 평가 저장되도록 서비스 롤 처리
    if (!admin) {
      return {
        ok: false as const,
        code: "error" as const,
        message: "평가 저장 설정이 준비되지 않았습니다.",
      };
    }

    const { error: tableErr } = await admin.from("job_ratings").insert({
      job_id: jobId,
      requester_id: session.user.id,
      worker_id: job.matched_profile_id,
      score,
      created_at: nowKstIso(),
    });

    if (!tableErr) {
      // profiles 누적 컬럼이 있는 환경에서는 함께 반영(실패해도 lib/ratings.ts는 job_ratings 원본 집계를 사용)
      try {
        const { data: wp } = await admin
          .from("profiles")
          .select("rating_total_score, rating_count")
          .eq("id", job.matched_profile_id)
          .maybeSingle();
        if (wp && typeof wp.rating_total_score === "number" && typeof wp.rating_count === "number") {
          await admin
            .from("profiles")
            .update({
              rating_total_score: wp.rating_total_score + score,
              rating_count: wp.rating_count + 1,
            })
            .eq("id", job.matched_profile_id);
        }
      } catch {
        // ignore best-effort cache counter sync
      }
    } else {
      if (tableErr.code === "23505") {
        return {
          ok: false as const,
          code: "already_rated" as const,
          message: "이미 별점 평가가 완료된 의뢰입니다.",
        };
      }

      // job_ratings 미생성 환경에서는 point_transactions(amount=0)에 안전 원장 기록
      const { data: workerProfile } = await admin
        .from("profiles")
        .select("points")
        .eq("id", job.matched_profile_id)
        .maybeSingle();

      const workerBalance =
        typeof workerProfile?.points === "number" && Number.isFinite(workerProfile.points)
          ? workerProfile.points
          : 0;

      const { error: fallbackErr } = await admin.from("point_transactions").insert({
        profile_id: job.matched_profile_id,
        job_id: jobId,
        amount: 0,
        balance_after: workerBalance,
        reason: makeFallbackRatingReason(score, session.user.id),
        created_at: nowKstIso(),
      });

      if (fallbackErr) {
        return {
          ok: false as const,
          code: "error" as const,
          message: "평가 기록 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.",
        };
      }
    }
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath(`/jobs/${jobId}/worker`);

  try {
    after(async () => {
      try {
        await notifyWorkerOfRatingReceived(jobId);
      } catch (notifyError) {
        console.error(`[jobs:submitJobRating] 평점 부여 푸시 실패 job=${jobId}:`, notifyError);
      }
    });
  } catch (notifyError) {
    console.error(`[jobs:submitJobRating] 평점 부여 푸시 예약 실패 job=${jobId}:`, notifyError);
  }

  return {
    ok: true as const,
    code: "rated" as const,
    score,
    message: `별 ${(score / 2).toFixed(1)}개 (${score}점/10점) 평가가 정상 반영되었습니다.`,
  };
}
