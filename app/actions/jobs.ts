"use server";

import { revalidatePath } from "next/cache";
import { alreadyAcceptedMessage } from "@/lib/format";
import { findMatchingMembers } from "@/lib/matching";
import { notifyJobCancelled, notifyJobCompleted, notifyJobMatched, notifyJobOpened } from "@/lib/notifications";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Job } from "@/lib/types";
import { parseJob } from "@/lib/validators";

export async function createJob(input: {
  sido: string;
  sigungu: string;
  addressDetail: string;
  workType: string;
  visitLocal: string;
  description: string;
  feeDigits: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 뒤 의뢰를 등록해 주세요." };
  }
  if (session.profile.status !== "approved") {
    return { ok: false as const, message: "승인된 회원만 의뢰를 등록할 수 있습니다." };
  }

  const parsed = parseJob(input);
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .insert({
      requester_id: session.user.id,
      sido: parsed.value.sido,
      sigungu: parsed.value.sigungu,
      address_detail: parsed.value.addressDetail,
      work_type: parsed.value.workType,
      visit_at: parsed.value.visitAt,
      description: parsed.value.description,
      fee: parsed.value.fee,
      status: "open",
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false as const, message: "의뢰를 등록하지 못했습니다. 승인 상태를 확인해 주세요." };
  }

  const job = data as Job;
  const matched = await findMatchingMembers(job.sido, job.sigungu, session.user.id);
  const mode = await notifyJobOpened(job, matched.members, matched.skipped);

  if (!matched.skipped) {
    const admin = createAdminClient();
    if (admin) {
      await admin.from("jobs").update({ notified_count: matched.members.length }).eq("id", job.id);
    }
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${job.id}`);
  return { ok: true as const, id: job.id, notifiedCount: matched.members.length, mode };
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
  let mode: "sent" | "dry_run" | "empty" | "skipped" | "failed" = "empty";
  if (recipients.length > 0) {
    const admin = createAdminClient();
    const { data: job } = admin
      ? await admin.from("jobs").select("*").eq("id", jobId).maybeSingle()
      : { data: null };
    if (job) {
      mode = await notifyJobOpened(job as Job, recipients, matched.skipped);
      if (!matched.skipped && admin) {
        await admin.from("jobs").update({ notified_count: recipients.length }).eq("id", jobId);
      }
    }
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  const sentText = mode === "sent"
    ? `${recipients.length}명에게 다시 알림톡을 보냈습니다.`
    : mode === "dry_run"
      ? `${recipients.length}명 재알림은 서버 콘솔에 dry-run으로 남았습니다.`
      : "이 지역에 다시 알릴 다른 승인 회원이 없습니다.";
  return { ok: true as const, message: `수락을 취소하고 의뢰를 다시 열었습니다. ${sentText}` };
}
