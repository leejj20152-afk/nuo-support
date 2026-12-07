"use server";

import { revalidatePath } from "next/cache";
import { resolveJobRequestAtMs } from "@/lib/activity-schedule";
import { getRatingEligibility, nowKstIso } from "@/lib/kst";
import { findMatchingMembers } from "@/lib/matching";
import {
  notifyJobApplied,
  notifyJobCancelled,
  notifyJobCompleted,
  notifyJobMatched,
  notifyJobOpened,
  type NotifyMode,
} from "@/lib/notifications";
import { REQUEST_SUBMISSION_LOCKED_MESSAGE } from "@/lib/request-lock";
import { ALIMTALK_POINT_COST } from "@/lib/points-constants";
import { isRequestSubmissionLocked } from "@/lib/service-settings";
import {
  EMPTY_WORKER_RATING_STATS,
  RATING_MAX_SCORE,
  RATING_MIN_SCORE,
  selectHighRatedThenRandom,
} from "@/lib/rating-utils";
import { getJobRatingsByJobIds, makeFallbackRatingReason } from "@/lib/ratings";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Job } from "@/lib/types";
import { parseJob } from "@/lib/validators";

function isMissingColumnError(message?: string, code?: string) {
  return (
    code === "42703" ||
    code === "PGRST204" ||
    Boolean(message?.includes("send_alimtalk")) ||
    Boolean(message?.includes("target_notify_count")) ||
    Boolean(message?.includes("points_charged")) ||
    Boolean(message?.includes("points"))
  );
}

async function refundPoints(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  profileId: string,
  amount: number,
  jobId: string | null = null,
  reason = "alimtalk_refund",
) {
  if (amount <= 0) return;
  const { error } = await admin.rpc("refund_points_for_alimtalk", {
    p_profile_id: profileId,
    p_amount: amount,
    p_job_id: jobId,
    p_reason: reason,
  });

  if (error) {
    console.warn(`[jobs:refund] RPC failed (${error.message}), applying direct fallback`);
    const result = await adjustPointsDirect(admin, profileId, amount, jobId, reason);
    if (!result.ok) {
      console.error(`[jobs:refund] direct refund failed (${result.code}) profile=${profileId} amount=${amount}`);
    }
  }
}

type DirectPointsResult =
  | { ok: true; balance: number; transactionId?: string }
  | { ok: false; code: "insufficient_points"; balance: number }
  | { ok: false; code: "schema_missing" | "conflict" | "error" };

/**
 * RPC가 없는 환경용 포인트 증감. 읽은 잔액과 같을 때만 갱신(낙관적 잠금)해 동시 요청의 이중 차감을 막습니다.
 */
async function adjustPointsDirect(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  profileId: string,
  delta: number,
  jobId: string | null,
  reason: string,
): Promise<DirectPointsResult> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data: prof, error: readErr } = await admin
      .from("profiles")
      .select("points")
      .eq("id", profileId)
      .maybeSingle();
    if (readErr) {
      return { ok: false, code: isMissingColumnError(readErr.message, readErr.code) ? "schema_missing" : "error" };
    }
    if (!prof || typeof prof.points !== "number") return { ok: false, code: "error" };

    const current = prof.points;
    if (delta < 0 && current < -delta) return { ok: false, code: "insufficient_points", balance: current };

    const next = current + delta;
    const { data: updated, error: updErr } = await admin
      .from("profiles")
      .update({ points: next })
      .eq("id", profileId)
      .eq("points", current)
      .select("id");
    if (updErr) {
      return { ok: false, code: isMissingColumnError(updErr.message, updErr.code) ? "schema_missing" : "error" };
    }
    if (!updated || updated.length === 0) continue;

    const { data: txRow, error: txErr } = await admin
      .from("point_transactions")
      .insert({ profile_id: profileId, job_id: jobId, amount: delta, balance_after: next, reason })
      .select("id")
      .maybeSingle();
    if (txErr) console.error(`[jobs:points] ledger insert failed (${txErr.message}) profile=${profileId}`);
    return { ok: true, balance: next, transactionId: txRow?.id };
  }
  return { ok: false, code: "conflict" };
}

type SpendPointsResult =
  | { ok: true; transactionId?: string }
  | { ok: false; code: "insufficient_points"; balance?: number }
  | { ok: false; code: "schema_missing" | "error" };

/**
 * 알림톡/LMS 발송 전 포인트 원자적 선차감 (RPC 우선, 미배포 환경은 낙관적 잠금 직접 차감).
 */
async function spendPoints(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  profileId: string,
  amount: number,
  jobId: string | null,
  reason: string,
): Promise<SpendPointsResult> {
  const { data, error } = await admin.rpc("spend_points_for_alimtalk", {
    p_profile_id: profileId,
    p_amount: amount,
    p_job_id: jobId,
    p_reason: reason,
  });

  if (error) {
    console.warn(`[jobs:spendPoints] RPC failed (${error.message}), attempting direct fallback`);
    const direct = await adjustPointsDirect(admin, profileId, -amount, jobId, reason);
    if (direct.ok) return { ok: true, transactionId: direct.transactionId };
    if (direct.code === "insufficient_points") {
      return { ok: false, code: "insufficient_points", balance: direct.balance };
    }
    return { ok: false, code: direct.code === "schema_missing" ? "schema_missing" : "error" };
  }

  const body = (data ?? {}) as { ok?: boolean; code?: string; balance?: number; transaction_id?: string };
  if (body.ok) return { ok: true, transactionId: body.transaction_id };
  if (body.code === "insufficient_points") {
    return {
      ok: false,
      code: "insufficient_points",
      balance: typeof body.balance === "number" ? body.balance : undefined,
    };
  }
  return { ok: false, code: "error" };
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
  sendAlimtalk?: boolean;
  notifyCountDigits?: string;
}) {
  try {
    const session = await getSessionContext({ includeRegions: false });
    if (!session.user || !session.profile) {
      return { ok: false as const, code: "unauthenticated" as const, message: "로그인한 뒤 의뢰를 등록해 주세요." };
    }
    if (session.profile.status !== "approved") {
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

    const shouldSendAlimtalk = input.sendAlimtalk !== false;
    const supabase = await createClient();
    const admin = createAdminClient();

    // 1) 알림톡 미발송(앱 의뢰서만 등록): 포인트 0P 차감, 솔라피 미발송
    if (!shouldSendAlimtalk) {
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
          send_alimtalk: false,
          target_notify_count: 0,
          points_charged: 0,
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

      revalidatePath("/");
      revalidatePath("/jobs");
      revalidatePath(`/jobs/${inserted.job.id}`);
      return {
        ok: true as const,
        id: inserted.job.id,
        notifiedCount: 0,
        chargedPoints: 0,
        mode: "app_only" as const,
      };
    }

    // 2) 알림톡 발송 선택: 발송 인원 숫자·범위 검증 + 포인트 잔액 원자적 차감 후 발송
    const rawDigits = (input.notifyCountDigits ?? "").trim();
    if (!/^\d+$/.test(rawDigits)) {
      return {
        ok: false as const,
        code: "invalid_count" as const,
        message: "알림톡 발송 인원 수는 숫자만 입력해 주세요.",
      };
    }
    const requestedCount = Number(rawDigits);
    if (!Number.isSafeInteger(requestedCount) || requestedCount < 1) {
      return {
        ok: false as const,
        code: "invalid_count" as const,
        message: "알림톡 발송 인원 수는 1명 이상 입력해 주세요.",
      };
    }

    // 일반 의뢰는 희망 방문 일시, 당일긴급은 지금(등록 시각)을 기준으로 활동 요일·시간대를 대조
    const requestAtMs = parsed.value.isUrgent ? Date.now() : Date.parse(parsed.value.visitAt);
    const matched = await findMatchingMembers(
      parsed.value.sido,
      parsed.value.sigungu,
      session.user.id,
      requestAtMs,
    );
    if (matched.skipped) {
      return {
        ok: false as const,
        code: "service_unavailable" as const,
        message: "알림톡 대상 조회를 사용할 수 없습니다. '알림톡 미발송(앱 의뢰서만 등록)'으로 진행해 주세요.",
      };
    }

    if (matched.members.length === 0) {
      return {
        ok: false as const,
        code: "no_recipients" as const,
        message:
          matched.regionMatchedCount > 0
            ? "선택한 지역 회원 중 의뢰 요청시간이 활동 요일·시간대에 해당하는 회원이 없습니다. 요청시간을 바꾸거나 '알림톡 미발송'을 선택해 주세요."
            : "선택한 지역에 알림톡 수신 대상(수행·모두 목적 승인 회원)이 없습니다. '알림톡 미발송'을 선택해 주세요.",
      };
    }

    if (requestedCount > matched.members.length) {
      return {
        ok: false as const,
        code: "exceeds_recipients" as const,
        availableCount: matched.members.length,
        message: `선택한 지역·요청시간의 수신 대상 인원은 최대 ${matched.members.length}명입니다. 발송 인원을 다시 입력해 주세요.`,
      };
    }

    // 고평점(평균 별점/누적 점수) 인원 우선 선발 + 남은 발송 인원 수만큼 공정 랜덤 추첨
    const targets = selectHighRatedThenRandom(
      matched.members,
      requestedCount,
      (member) => member.rating_stats ?? EMPTY_WORKER_RATING_STATS,
    );
    const requiredPoints = targets.length * ALIMTALK_POINT_COST;

    if (!admin) {
      return {
        ok: false as const,
        code: "service_unavailable" as const,
        message: "포인트 차감 서버 설정이 준비되지 않았습니다. '알림톡 미발송'으로 등록해 주세요.",
      };
    }

    // 포인트 원자적 선차감 (RPC 시도 후 직접 업데이트 폴백 지원)
    const spend = await spendPoints(admin, session.user.id, requiredPoints, null, "alimtalk_send");
    if (!spend.ok) {
      if (spend.code === "insufficient_points") {
        return {
          ok: false as const,
          code: "insufficient_points" as const,
          currentPoints: spend.balance ?? session.profile.points,
          requiredPoints,
          message: "포인트를 충전 후 사용해주세요.",
        };
      }
      return {
        ok: false as const,
        code: "spend_failed" as const,
        message:
          spend.code === "schema_missing"
            ? "포인트 차감 설정이 준비되지 않아 알림톡을 발송할 수 없습니다. '알림톡 미발송'으로 등록하거나 관리자에게 문의해 주세요."
            : "포인트 차감 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
      };
    }
    const spendTransactionId = spend.transactionId;

    // 의뢰 등록 (실패 시 선차감 포인트 전액 즉시 환불)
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
        send_alimtalk: true,
        target_notify_count: targets.length,
        points_charged: 0,
      },
      admin,
    );

    if (!inserted.ok) {
      await refundPoints(admin, session.user.id, requiredPoints, null, "job_insert_failed_refund");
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

    // 선차감 원장 행에 job_id 연결
    if (spendTransactionId) {
      await admin
        .from("point_transactions")
        .update({ job_id: job.id })
        .eq("id", spendTransactionId);
    }

    // 솔라피 알림톡 발송 (선택된 수량만큼 병렬 전송)
    const notifyResult = await notifyJobOpened(job, targets, false);

    // 실제 발송 성공 건수만 최종 과금하고, 실패/미발송(dry-run) 건은 즉시 환불
    const actualSentCount = notifyResult.sentCount;
    const unbilledCount = Math.max(0, targets.length - actualSentCount);
    const refundPointsAmount = unbilledCount * ALIMTALK_POINT_COST;
    const chargedPoints = actualSentCount * ALIMTALK_POINT_COST;

    if (refundPointsAmount > 0) {
      await refundPoints(
        admin,
        session.user.id,
        refundPointsAmount,
        job.id,
        notifyResult.dryRunCount > 0 ? "alimtalk_dry_run_refund" : "alimtalk_failed_refund",
      );
    }

    // 의뢰 행에 실제 발송 건수 및 최종 차감 포인트 기록
    const { error: updateErr } = await admin
      .from("jobs")
      .update({
        notified_count: actualSentCount,
        points_charged: chargedPoints,
      })
      .eq("id", job.id);

    if (updateErr && isMissingColumnError(updateErr.message, updateErr.code)) {
      await admin.from("jobs").update({ notified_count: actualSentCount }).eq("id", job.id);
    }

    revalidatePath("/");
    revalidatePath("/jobs");
    revalidatePath("/jobs/new");
    revalidatePath("/me");
    revalidatePath(`/jobs/${job.id}`);

    return {
      ok: true as const,
      id: job.id,
      notifiedCount: actualSentCount,
      chargedPoints,
      mode: notifyResult.mode,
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
    send_alimtalk: boolean;
    target_notify_count: number;
    points_charged: number;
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

export async function completeJob(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) {
    return { ok: false as const, message: "로그인한 뒤 완료할 수 있습니다." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("complete_job", { p_job_id: jobId });
  if (error) {
    return { ok: false as const, message: "완료 처리 중 오류가 났습니다. 잠시 후 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as { ok?: boolean; code?: string };
  if (!body.ok) {
    return { ok: false as const, message: "수락한 본인만 진행 중인 작업을 완료할 수 있습니다." };
  }

  try {
    await notifyJobCompleted(jobId, session.user.id);
  } catch (notifyError) {
    console.error(`[jobs:completeJob] 완료 알림 실패 job=${jobId}:`, notifyError);
  }
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true as const, message: "작업을 완료했습니다. 의뢰자에게 완료 알림을 보냈습니다." };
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

  await notifyJobCancelled(jobId, session.user.id, cleanReason);
  const resend = await resendOpenedNotice(jobId, body.requester_id, body.sido, body.sigungu, session.user.id);

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);
  const sentText =
    resend.mode === "sent"
      ? `${resend.sentCount}명에게 다시 알림톡을 보냈습니다.`
      : resend.mode === "dry_run"
        ? "재알림은 서버 콘솔에 dry-run으로 남았습니다."
        : resend.mode === "app_only"
          ? "알림톡 미발송 의뢰라 앱 목록에만 다시 공개했습니다."
          : resend.mode === "insufficient_points"
            ? "의뢰자 포인트가 부족해 알림톡 재발송 없이 앱 목록에만 다시 공개했습니다."
            : resend.mode === "not_configured"
              ? "알림톡 채널·템플릿 설정이 완료되지 않아 알림톡은 다시 보내지 않았습니다. (포인트 차감 없음)"
              : resend.mode === "failed"
                ? "알림톡 재발송에 실패해 앱 목록에만 다시 공개했습니다. (포인트 차감 없음)"
                : "이 지역에 의뢰 요청시간에 활동하는 다른 승인 회원이 없어 알림톡은 다시 보내지 않았습니다.";
  return { ok: true as const, message: `수락을 취소하고 의뢰를 다시 열었습니다. ${sentText}` };
}

/**
 * 매칭 취소로 다시 열린 의뢰의 알림톡/LMS 재발송.
 * 재발송도 의뢰자 포인트를 건당 차감하며, 의뢰자가 처음 선택한 발송 인원과 보유 포인트 범위를 넘지 않습니다.
 */
async function resendOpenedNotice(
  jobId: string,
  requesterId: string,
  sido: string,
  sigungu: string,
  cancellerId: string,
): Promise<{ mode: NotifyMode | "insufficient_points"; sentCount: number }> {
  const admin = createAdminClient();
  if (!admin) return { mode: "skipped", sentCount: 0 };

  const { data: jobRow } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
  if (!jobRow) return { mode: "empty", sentCount: 0 };
  const job = jobRow as Job;
  if (job.send_alimtalk === false) return { mode: "app_only", sentCount: 0 };

  const matched = await findMatchingMembers(
    sido,
    sigungu,
    requesterId,
    resolveJobRequestAtMs(job.visit_at, job.created_at),
  );
  if (matched.skipped) return { mode: "skipped", sentCount: 0 };
  const recipients = matched.members.filter((member) => member.profile_id !== cancellerId);
  if (recipients.length === 0) return { mode: "empty", sentCount: 0 };

  const { data: requester } = await admin.from("profiles").select("points").eq("id", requesterId).maybeSingle();
  const balance = typeof requester?.points === "number" ? requester.points : 0;
  const paidCount = (job.target_notify_count ?? 0) > 0 ? job.target_notify_count ?? 0 : job.notified_count ?? 0;
  const count = Math.min(recipients.length, paidCount, Math.floor(balance / ALIMTALK_POINT_COST));
  if (count <= 0) {
    return { mode: paidCount > 0 ? "insufficient_points" : "empty", sentCount: 0 };
  }

  const targets = selectHighRatedThenRandom(
    recipients,
    count,
    (member) => member.rating_stats ?? EMPTY_WORKER_RATING_STATS,
  );
  const requiredPoints = targets.length * ALIMTALK_POINT_COST;
  const spend = await spendPoints(admin, requesterId, requiredPoints, jobId, "alimtalk_resend");
  if (!spend.ok) {
    return { mode: spend.code === "insufficient_points" ? "insufficient_points" : "failed", sentCount: 0 };
  }

  const notifyResult = await notifyJobOpened(job, targets, false);
  const refundAmount = Math.max(0, targets.length - notifyResult.sentCount) * ALIMTALK_POINT_COST;
  if (refundAmount > 0) {
    await refundPoints(
      admin,
      requesterId,
      refundAmount,
      jobId,
      notifyResult.dryRunCount > 0 ? "alimtalk_dry_run_refund" : "alimtalk_failed_refund",
    );
  }

  const chargedPoints = notifyResult.sentCount * ALIMTALK_POINT_COST;
  const { error: updateErr } = await admin
    .from("jobs")
    .update({
      notified_count: notifyResult.sentCount,
      points_charged: (job.points_charged ?? 0) + chargedPoints,
    })
    .eq("id", jobId);
  if (updateErr && isMissingColumnError(updateErr.message, updateErr.code)) {
    await admin.from("jobs").update({ notified_count: notifyResult.sentCount }).eq("id", jobId);
  }

  return { mode: notifyResult.mode, sentCount: notifyResult.sentCount };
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
 * 금액 조정 등으로 바뀐 의뢰 내용을 알림톡으로 다시 보냅니다.
 * 최초 발송과 같은 기준(건당 ALIMTALK_POINT_COST)으로 의뢰자 포인트를 추가 차감하며,
 * 잔액이 부족하면 발송하지 않습니다. 실패·dry-run 건은 즉시 환불합니다.
 */
export async function resendJobAlimtalk(jobId: string, countDigits: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, code: "unauthenticated" as const, message: "로그인한 뒤 다시 시도해 주세요." };
  }
  if (session.profile.status !== "approved") {
    return { ok: false as const, code: "not_approved" as const, message: "승인된 회원만 알림톡을 발송할 수 있습니다." };
  }

  const digits = countDigits.trim();
  const requestedCount = /^\d+$/.test(digits) ? Number(digits) : NaN;
  if (!Number.isSafeInteger(requestedCount) || requestedCount < 1) {
    return { ok: false as const, code: "invalid_count" as const, message: "발송 인원 수를 1명 이상의 숫자로 입력해 주세요." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false as const, code: "service_unavailable" as const, message: "알림톡 발송 서버 설정이 준비되지 않았습니다." };
  }

  const { data: jobRow } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
  const job = jobRow as Job | null;
  if (!job) {
    return { ok: false as const, code: "not_found" as const, message: "삭제되었거나 존재하지 않는 의뢰입니다." };
  }
  if (job.requester_id !== session.user.id) {
    return { ok: false as const, code: "forbidden" as const, message: "본인이 등록한 의뢰만 알림톡을 재발송할 수 있습니다." };
  }
  if (job.status !== "open" || job.completed_at) {
    return { ok: false as const, code: "not_open" as const, message: "요청중 상태의 의뢰만 알림톡을 재발송할 수 있습니다." };
  }

  const matched = await findMatchingMembers(
    job.sido,
    job.sigungu,
    job.requester_id,
    resolveJobRequestAtMs(job.visit_at, job.created_at),
  );
  if (matched.skipped) {
    return { ok: false as const, code: "service_unavailable" as const, message: "알림톡 대상 조회를 사용할 수 없습니다." };
  }
  if (matched.members.length === 0) {
    return {
      ok: false as const,
      code: "no_recipients" as const,
      message:
        matched.regionMatchedCount > 0
          ? "이 지역 회원 중 의뢰 요청시간이 활동 요일·시간대에 해당하는 회원이 없습니다."
          : "이 지역에 알림톡 수신 대상(수행·모두 목적 승인 회원)이 없습니다.",
    };
  }
  if (requestedCount > matched.members.length) {
    return {
      ok: false as const,
      code: "exceeds_recipients" as const,
      availableCount: matched.members.length,
      message: `이 지역·요청시간의 수신 대상 인원은 최대 ${matched.members.length}명입니다. 발송 인원을 다시 입력해 주세요.`,
    };
  }

  const targets = selectHighRatedThenRandom(
    matched.members,
    requestedCount,
    (member) => member.rating_stats ?? EMPTY_WORKER_RATING_STATS,
  );
  const requiredPoints = targets.length * ALIMTALK_POINT_COST;

  const spend = await spendPoints(admin, session.user.id, requiredPoints, jobId, "alimtalk_fee_resend");
  if (!spend.ok) {
    if (spend.code === "insufficient_points") {
      return {
        ok: false as const,
        code: "insufficient_points" as const,
        currentPoints: spend.balance ?? session.profile.points,
        requiredPoints,
        message: "포인트를 충전 후 사용해주세요.",
      };
    }
    return {
      ok: false as const,
      code: "spend_failed" as const,
      message: "포인트 차감 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  const notifyResult = await notifyJobOpened(job, targets, false);
  const unbilledCount = Math.max(0, targets.length - notifyResult.sentCount);
  if (unbilledCount > 0) {
    await refundPoints(
      admin,
      session.user.id,
      unbilledCount * ALIMTALK_POINT_COST,
      jobId,
      notifyResult.dryRunCount > 0 ? "alimtalk_dry_run_refund" : "alimtalk_failed_refund",
    );
  }

  const chargedPoints = notifyResult.sentCount * ALIMTALK_POINT_COST;
  const { error: updateErr } = await admin
    .from("jobs")
    .update({
      send_alimtalk: true,
      notified_count: (job.notified_count ?? 0) + notifyResult.sentCount,
      target_notify_count: Math.max(job.target_notify_count ?? 0, targets.length),
      points_charged: (job.points_charged ?? 0) + chargedPoints,
    })
    .eq("id", jobId);
  if (updateErr) {
    console.error(`[jobs:resendJobAlimtalk] 발송 기록 갱신 실패 (${updateErr.message}) job=${jobId}`);
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath(`/jobs/${jobId}`);

  if (notifyResult.sentCount === 0 && notifyResult.mode !== "dry_run") {
    return {
      ok: false as const,
      code: "send_failed" as const,
      message:
        notifyResult.mode === "not_configured"
          ? "알림톡 채널·템플릿 설정이 완료되지 않아 발송하지 못했고 포인트는 차감되지 않았습니다. 관리자에게 문의해 주세요."
          : "알림톡 발송에 실패해 포인트는 차감되지 않았습니다. 잠시 후 다시 시도해 주세요.",
    };
  }
  return {
    ok: true as const,
    sentCount: notifyResult.sentCount,
    chargedPoints,
    message:
      notifyResult.mode === "dry_run"
        ? "알림톡 발송 설정이 없어 서버 콘솔에 dry-run으로 남겼으며 포인트는 차감되지 않았습니다."
        : `조정된 금액으로 ${notifyResult.sentCount}명에게 알림톡을 다시 보냈습니다. (${chargedPoints.toLocaleString()}P 차감)`,
  };
}

/**
 * 의뢰자 본인 취소 시 이미 발송 완료된 알림톡 포인트(건당 30P) 환불 정책 플래그.
 * - 원칙(false): 솔라피 알림톡 실발송 비용이 이미 발생했으므로 차감된 포인트와 point_transactions 원장 기록을 그대로 유지합니다.
 * - 향후 운영 정책상 의뢰 취소 시 환불을 허용해야 할 경우 이 상수만 true로 전환하면 아래 maybeRefundPointsOnRequesterCancel()이 동작합니다.
 */
const REFUND_POINTS_ON_REQUESTER_CANCEL = false;

async function maybeRefundPointsOnRequesterCancel(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  requesterId: string,
  jobId: string,
  pointsCharged: number,
) {
  if (!REFUND_POINTS_ON_REQUESTER_CANCEL || pointsCharged <= 0) return;
  await admin.rpc("refund_points_for_alimtalk", {
    p_profile_id: requesterId,
    p_amount: pointsCharged,
    p_job_id: jobId,
    p_reason: "requester_job_cancelled_refund",
  });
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

  if (session.profile.status !== "approved") {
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
      const already = body.code === "already_applied";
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
          : "작업희망이 접수되었습니다. 의뢰자에게 알림을 보냈습니다.",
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
    .select("id")
    .eq("job_id", jobId)
    .eq("applicant_id", session.user.id)
    .maybeSingle();

  if (existing?.id) {
    return {
      ok: true as const,
      code: "already_applied" as const,
      message: "이미 작업희망을 신청한 의뢰입니다.",
    };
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
    message: "작업희망이 접수되었습니다. 의뢰자에게 알림을 보냈습니다.",
  };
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
  const { data: rpcData, error: rpcError } = await supabase.rpc("select_job_applicant", {
    p_job_id: jobId,
    p_applicant_id: applicantId,
  });

  if (rpcError) {
    console.warn(`[jobs:selectJobApplicant] select_job_applicant RPC failed (falling back):`, rpcError);
  }

  if (!rpcError && rpcData) {
    const body = rpcData as { ok?: boolean; code?: string };
    if (!body.ok) {
      return { ok: false as const, message: "작업희망자 매칭 확정에 실패했습니다." };
    }
  } else {
    const admin = createAdminClient();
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

    const { data: updatedRows, error: updErr } = await admin
      .from("jobs")
      .update({
        status: "matched",
        matched_profile_id: applicantId,
        matched_at: nowKstIso(),
      })
      .eq("id", jobId)
      .eq("status", "open")
      .select("id");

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

    await admin
      .from("job_applications")
      .update({ status: "rejected" })
      .eq("job_id", jobId)
      .neq("applicant_id", applicantId);
  }

  await notifyJobMatched(jobId);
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
 * - 이미 발송된 알림톡 차감 포인트(건당 30P)는 point_transactions 원장에 정산 기록으로 유지됩니다.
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

  let { data: job, error: jobErr } = await reader
    .from("jobs")
    .select("id, requester_id, status, completed_at, points_charged")
    .eq("id", jobId)
    .maybeSingle();

  if (jobErr && isMissingColumnError(jobErr.message, jobErr.code)) {
    const retry = await reader
      .from("jobs")
      .select("id, requester_id, status, completed_at")
      .eq("id", jobId)
      .maybeSingle();
    job = retry.data as typeof job;
    jobErr = retry.error;
  }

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

  const chargedPoints =
    typeof (job as { points_charged?: unknown }).points_charged === "number"
      ? ((job as { points_charged: number }).points_charged ?? 0)
      : 0;

  if (admin) {
    await maybeRefundPointsOnRequesterCancel(admin, job.requester_id, job.id, chargedPoints);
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

  if (!rpcError && rpcData) {
    const body = rpcData as { ok?: boolean; code?: string };
    if (!body.ok) {
      if (body.code === "too_early") {
        return {
          ok: false as const,
          code: "too_early" as const,
          openAtLabel: eligibility.openAtLabel,
          message: "작업 완료 후 안정성 확인을 위해 익일 12:00부터 평가할 수 있습니다.",
        };
      }
      if (body.code === "already_rated") {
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

    if (tableErr) {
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

  return {
    ok: true as const,
    code: "rated" as const,
    score,
    message: `별 ${(score / 2).toFixed(1)}개 (${score}점/10점) 평가가 정상 반영되었습니다.`,
  };
}
