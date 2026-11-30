"use server";

import { revalidatePath } from "next/cache";
import { alreadyAcceptedMessage } from "@/lib/format";
import { findMatchingMembers } from "@/lib/matching";
import {
  notifyJobCancelled,
  notifyJobCompleted,
  notifyJobMatched,
  notifyJobOpened,
} from "@/lib/notifications";
import { ALIMTALK_POINT_COST } from "@/lib/points-constants";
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
    Boolean(message?.includes("points_charged"))
  );
}

export async function createJob(input: {
  sido: string;
  sigungu: string;
  addressDetail?: string;
  workType: string;
  visitLocal: string;
  description: string;
  feeDigits: string;
  sendAlimtalk?: boolean;
  notifyCountDigits?: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, code: "unauthenticated" as const, message: "로그인한 뒤 의뢰를 등록해 주세요." };
  }
  if (session.profile.status !== "approved") {
    return { ok: false as const, code: "not_approved" as const, message: "승인된 회원만 의뢰를 등록할 수 있습니다." };
  }

  const parsed = parseJob(input);
  if (!parsed.ok) return { ok: false as const, code: "invalid" as const, message: parsed.message };

  const shouldSendAlimtalk = input.sendAlimtalk !== false;
  const supabase = await createClient();

  // 1) 알림톡 미발송(앱 의뢰서만 등록): 포인트 0P 차감, 솔라피 미발송
  if (!shouldSendAlimtalk) {
    const inserted = await insertJobRow(supabase, {
      requester_id: session.user.id,
      sido: parsed.value.sido,
      sigungu: parsed.value.sigungu,
      address_detail: parsed.value.addressDetail,
      work_type: parsed.value.workType,
      visit_at: parsed.value.visitAt,
      description: parsed.value.description,
      fee: parsed.value.fee,
      status: "open",
      send_alimtalk: false,
      target_notify_count: 0,
      points_charged: 0,
    });

    if (!inserted.ok) {
      return {
        ok: false as const,
        code: "insert_failed" as const,
        message: "의뢰를 등록하지 못했습니다. 승인 상태를 확인해 주세요.",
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

  const matched = await findMatchingMembers(parsed.value.sido, parsed.value.sigungu, session.user.id);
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
      message: "선택한 지역에 알림톡 수신 대상(수행·모두 목적 승인 회원)이 없습니다. '알림톡 미발송'을 선택해 주세요.",
    };
  }

  if (requestedCount > matched.members.length) {
    return {
      ok: false as const,
      code: "exceeds_recipients" as const,
      availableCount: matched.members.length,
      message: `선택한 지역의 수신 대상 인원은 최대 ${matched.members.length}명입니다. 발송 인원을 다시 입력해 주세요.`,
    };
  }

  const targets = matched.members.slice(0, requestedCount);
  const requiredPoints = targets.length * ALIMTALK_POINT_COST;

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false as const,
      code: "service_unavailable" as const,
      message: "포인트 차감 서버 설정이 준비되지 않았습니다. '알림톡 미발송'으로 등록해 주세요.",
    };
  }

  // 포인트 원자적 선차감 (ROW LOCK FOR UPDATE)
  const { data: spendData, error: spendError } = await admin.rpc("spend_points_for_alimtalk", {
    p_profile_id: session.user.id,
    p_amount: requiredPoints,
    p_job_id: null,
    p_reason: "alimtalk_send",
  });

  if (spendError) {
    // 마이그레이션 전 RPC 미존재 시에도 부족 여부는 즉시 안내
    if (session.profile.points < requiredPoints) {
      return {
        ok: false as const,
        code: "insufficient_points" as const,
        currentPoints: session.profile.points,
        requiredPoints,
        message: "포인트를 충전 후 사용해주세요.",
      };
    }
    return {
      ok: false as const,
      code: "migration_required" as const,
      message: "포인트 DB 마이그레이션(supabase/migrate-points-purpose.sql)을 먼저 실행해 주세요.",
    };
  }

  const spendBody = (spendData ?? {}) as {
    ok?: boolean;
    code?: string;
    balance?: number;
    transaction_id?: string;
  };

  if (!spendBody.ok) {
    if (spendBody.code === "insufficient_points") {
      return {
        ok: false as const,
        code: "insufficient_points" as const,
        currentPoints: typeof spendBody.balance === "number" ? spendBody.balance : session.profile.points,
        requiredPoints,
        message: "포인트를 충전 후 사용해주세요.",
      };
    }
    return {
      ok: false as const,
      code: "spend_failed" as const,
      message: "포인트 확인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  // 의뢰 등록 (실패 시 선차감 포인트 전액 즉시 환불)
  const inserted = await insertJobRow(supabase, {
    requester_id: session.user.id,
    sido: parsed.value.sido,
    sigungu: parsed.value.sigungu,
    address_detail: parsed.value.addressDetail,
    work_type: parsed.value.workType,
    visit_at: parsed.value.visitAt,
    description: parsed.value.description,
    fee: parsed.value.fee,
    status: "open",
    send_alimtalk: true,
    target_notify_count: targets.length,
    points_charged: 0,
  });

  if (!inserted.ok) {
    await admin.rpc("refund_points_for_alimtalk", {
      p_profile_id: session.user.id,
      p_amount: requiredPoints,
      p_job_id: null,
      p_reason: "job_insert_failed_refund",
    });
    return {
      ok: false as const,
      code: "insert_failed" as const,
      message: "의뢰를 등록하지 못했습니다. 승인 상태를 확인해 주세요.",
    };
  }

  const job = inserted.job;

  // 선차감 원장 행에 job_id 연결
  if (spendBody.transaction_id) {
    await admin
      .from("point_transactions")
      .update({ job_id: job.id })
      .eq("id", spendBody.transaction_id);
  }

  // 솔라피 알림톡 발송 (선택된 수량만큼)
  const notifyResult = await notifyJobOpened(job, targets, false);

  // 실제 발송 성공 건수만 최종 과금하고, 실패/미발송(dry-run) 건은 즉시 환불
  const actualSentCount = notifyResult.sentCount;
  const unbilledCount = Math.max(0, targets.length - actualSentCount);
  const refundPoints = unbilledCount * ALIMTALK_POINT_COST;
  const chargedPoints = actualSentCount * ALIMTALK_POINT_COST;

  if (refundPoints > 0) {
    await admin.rpc("refund_points_for_alimtalk", {
      p_profile_id: session.user.id,
      p_amount: refundPoints,
      p_job_id: job.id,
      p_reason: notifyResult.dryRunCount > 0 ? "alimtalk_dry_run_refund" : "alimtalk_failed_refund",
    });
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
    status: "open";
    send_alimtalk: boolean;
    target_notify_count: number;
    points_charged: number;
  },
) {
  let { data, error } = await supabase.from("jobs").insert(row).select("*").single();

  if (error && isMissingColumnError(error.message, error.code)) {
    const retry = await supabase
      .from("jobs")
      .insert({
        requester_id: row.requester_id,
        sido: row.sido,
        sigungu: row.sigungu,
        address_detail: row.address_detail,
        work_type: row.work_type,
        visit_at: row.visit_at,
        description: row.description,
        fee: row.fee,
        status: row.status,
      })
      .select("*")
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) return { ok: false as const };
  return { ok: true as const, job: data as Job };
}

export async function acceptJob(jobId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, code: "unauthenticated", message: "로그인한 뒤 수락할 수 있습니다." };
  }
  if (session.profile.status !== "approved") {
    return { ok: false as const, code: "not_approved", message: "승인된 회원만 작업을 수락할 수 있습니다." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_job", { p_job_id: jobId });
  if (error) {
    return { ok: false as const, code: "error", message: "수락 처리 중 오류가 났습니다. 잠시 후 다시 시도해 주세요." };
  }

  const body = (data ?? {}) as { ok?: boolean; code?: string; accepter_label?: string };
  if (body.code === "already_matched") {
    const label = body.accepter_label || "다른 회원";
    return {
      ok: false as const,
      code: "already_matched",
      accepterLabel: label,
      message: alreadyAcceptedMessage(label),
    };
  }
  if (body.code === "own_job") {
    return { ok: false as const, code: "own_job", message: "본인이 등록한 의뢰는 수락할 수 없습니다." };
  }
  if (body.code === "not_approved") {
    return { ok: false as const, code: "not_approved", message: "승인된 회원만 작업을 수락할 수 있습니다." };
  }
  if (body.code === "outside_region") {
    return { ok: false as const, code: "outside_region", message: "이 의뢰의 활동 지역에 등록된 승인 회원만 수락할 수 있습니다." };
  }
  if (!body.ok) {
    return { ok: false as const, code: body.code ?? "error", message: "지금은 이 의뢰를 수락할 수 없습니다." };
  }

  await notifyJobMatched(jobId);
  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true as const, code: "matched" as const, message: "작업을 수락했습니다. 의뢰자 연락처가 공개되었습니다." };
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

  await notifyJobCompleted(jobId, session.user.id);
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
  const matched = await findMatchingMembers(body.sido, body.sigungu, body.requester_id);
  const recipients = matched.members.filter((member) => member.profile_id !== session.user?.id);
  let mode: "sent" | "dry_run" | "empty" | "skipped" | "failed" | "app_only" = "empty";
  let sentCount = 0;
  if (recipients.length > 0) {
    const admin = createAdminClient();
    const { data: job } = admin
      ? await admin.from("jobs").select("*").eq("id", jobId).maybeSingle()
      : { data: null };
    if (job) {
      const notifyResult = await notifyJobOpened(job as Job, recipients, matched.skipped);
      mode = notifyResult.mode;
      sentCount = notifyResult.sentCount;
      if (!matched.skipped && admin) {
        await admin.from("jobs").update({ notified_count: sentCount }).eq("id", jobId);
      }
    }
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  const sentText = mode === "sent"
    ? `${sentCount}명에게 다시 알림톡을 보냈습니다.`
    : mode === "dry_run"
      ? `${recipients.length}명 재알림은 서버 콘솔에 dry-run으로 남았습니다.`
      : "이 지역에 다시 알릴 다른 승인 회원이 없습니다.";
  return { ok: true as const, message: `수락을 취소하고 의뢰를 다시 열었습니다. ${sentText}` };
}
