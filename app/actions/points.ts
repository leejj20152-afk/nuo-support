"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const MAX_TRANSFER_POINTS = 1_000_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TRANSFER_REJECTIONS: Record<string, string> = {
  unauthenticated: "로그인한 뒤 다시 시도해 주세요.",
  bad_request: "요청 정보가 올바르지 않습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.",
  bad_amount: `이관 포인트는 1P 이상 ${MAX_TRANSFER_POINTS.toLocaleString("ko-KR")}P 이하의 정수로 입력해 주세요.`,
  self_transfer: "본인에게는 포인트를 이관할 수 없습니다.",
  recipient_not_found: "해당 가입 이메일의 회원을 찾을 수 없습니다. (탈퇴 회원 포함)",
  recipient_not_approved: "가입 승인이 완료되지 않은 회원에게는 포인트를 이관할 수 없습니다.",
  sender_inactive: "포인트를 이관할 수 없는 계정 상태입니다.",
  sender_not_approved: "가입 승인 완료 후 포인트를 이관할 수 있습니다.",
  insufficient_points: "보유 포인트보다 많은 포인트는 이관할 수 없습니다.",
  duplicate_in_progress: "같은 이관 요청이 이미 처리 중입니다. 잠시 후 이관 내역을 확인해 주세요.",
};

function normalizeEmail(raw: string) {
  return raw.trim().toLowerCase();
}

export async function lookupPointRecipient(email: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) return { ok: false as const, message: TRANSFER_REJECTIONS.unauthenticated };

  const normalized = normalizeEmail(email);
  if (!EMAIL_PATTERN.test(normalized) || normalized.length > 254) {
    return { ok: false as const, message: "받는 회원의 가입 이메일을 정확히 입력해 주세요." };
  }
  if (normalized === normalizeEmail(session.user.email ?? "")) {
    return { ok: false as const, message: TRANSFER_REJECTIONS.self_transfer };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("lookup_point_recipient", { p_email: normalized });
  if (error) {
    console.error(`[points:lookup] RPC failed (${error.message})`);
    return { ok: false as const, message: "회원 확인 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as { ok?: boolean; code?: string; label?: string; contact?: string };
  if (!body.ok) {
    return { ok: false as const, message: TRANSFER_REJECTIONS[body.code ?? ""] ?? "회원을 확인하지 못했습니다." };
  }
  return {
    ok: true as const,
    email: normalized,
    label: body.label ?? "회원",
    contact: body.contact ?? "",
  };
}

export async function transferPoints(input: {
  recipientEmail: string;
  amount: number;
  requestKey: string;
  memo?: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: TRANSFER_REJECTIONS.unauthenticated };
  }

  const email = normalizeEmail(input.recipientEmail);
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return { ok: false as const, message: "받는 회원의 가입 이메일을 정확히 입력해 주세요." };
  }
  if (email === normalizeEmail(session.user.email ?? "")) {
    return { ok: false as const, message: TRANSFER_REJECTIONS.self_transfer };
  }
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > MAX_TRANSFER_POINTS) {
    return { ok: false as const, message: TRANSFER_REJECTIONS.bad_amount };
  }
  if (!UUID_PATTERN.test(input.requestKey)) {
    return { ok: false as const, message: TRANSFER_REJECTIONS.bad_request };
  }
  const memo = (input.memo ?? "").trim().slice(0, 100);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("transfer_points", {
    p_recipient_email: email,
    p_amount: input.amount,
    p_request_key: input.requestKey,
    p_memo: memo || null,
  });
  if (error) {
    console.error(`[points:transfer] RPC failed (${error.message})`);
    return { ok: false as const, message: "포인트 이관 중 오류가 발생했습니다. 이관 내역을 확인한 뒤 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as {
    ok?: boolean;
    code?: string;
    amount?: number;
    balance_after?: number;
    recipient_label?: string;
  };
  if (!body.ok) {
    return { ok: false as const, message: TRANSFER_REJECTIONS[body.code ?? ""] ?? "포인트를 이관하지 못했습니다." };
  }

  revalidatePath("/", "layout");
  return {
    ok: true as const,
    message: `${body.recipient_label ?? "회원"}님에게 ${(body.amount ?? input.amount).toLocaleString("ko-KR")}P를 이관했습니다. (잔여 ${(body.balance_after ?? 0).toLocaleString("ko-KR")}P)`,
  };
}
