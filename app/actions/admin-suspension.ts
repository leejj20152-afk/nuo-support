"use server";

import { revalidatePath } from "next/cache";
import { nowKstIso } from "@/lib/kst";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f-]{36}$/i;

function cleanReason(reason: string) {
  return reason.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim();
}

export async function suspendMember(profileId: string, reason: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 이용정지할 수 있습니다." };
  }
  if (!UUID_RE.test(profileId)) {
    return { ok: false as const, message: "회원을 찾지 못했습니다." };
  }
  if (profileId === session.user.id) {
    return { ok: false as const, message: "본인 계정은 이용정지할 수 없습니다." };
  }

  const cleanedReason = cleanReason(reason);
  if (cleanedReason.length < 2 || cleanedReason.length > 500) {
    return { ok: false as const, message: "이용정지 사유는 2자 이상 500자 이하로 입력해 주세요." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false as const, message: "이용정지 처리 서버 설정이 준비되지 않았습니다." };
  }

  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id, phone, business_number, status, is_admin, withdrawn_at, suspended_at, base_location")
    .eq("id", profileId)
    .maybeSingle();

  if (targetError || !target) {
    return { ok: false as const, message: "회원을 찾지 못했습니다." };
  }
  if (target.is_admin) {
    return { ok: false as const, message: "관리자 계정은 이용정지할 수 없습니다." };
  }
  if (target.withdrawn_at || target.base_location === "탈퇴회원") {
    return { ok: false as const, message: "이미 탈퇴한 회원은 이용정지할 수 없습니다." };
  }
  if (target.suspended_at) {
    return { ok: false as const, message: "이미 이용정지된 회원입니다." };
  }

  const suspendedAt = nowKstIso();
  const { error: updateError } = await admin
    .from("profiles")
    .update({
      status: "rejected",
      suspended_at: suspendedAt,
      suspended_reason: cleanedReason,
      suspended_by: session.user.id,
    })
    .eq("id", profileId);

  if (updateError) {
    console.error(`[admin] 이용정지 실패 (${updateError.message})`);
    return { ok: false as const, message: "이용정지하지 못했습니다." };
  }

  const businessNumber =
    typeof target.business_number === "string" && /^[0-9]{10}$/.test(target.business_number)
      ? target.business_number
      : null;
  const { error: historyError } = await admin.from("member_suspension_history").insert({
    profile_id: profileId,
    phone: String(target.phone ?? ""),
    business_number: businessNumber,
    reason: cleanedReason,
    suspended_by: session.user.id,
    suspended_at: suspendedAt,
  });
  if (historyError) {
    console.error(`[admin] 이용정지 이력 저장 실패 (${historyError.message})`);
  }

  revalidatePath("/admin");
  revalidatePath("/market-direct");
  revalidatePath("/me");
  revalidatePath("/jobs");
  return { ok: true as const };
}

export async function unsuspendMember(profileId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 정지를 해제할 수 있습니다." };
  }
  if (!UUID_RE.test(profileId)) {
    return { ok: false as const, message: "회원을 찾지 못했습니다." };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false as const, message: "정지 해제 서버 설정이 준비되지 않았습니다." };
  }

  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id, is_admin, withdrawn_at, suspended_at, base_location")
    .eq("id", profileId)
    .maybeSingle();

  if (targetError || !target) {
    return { ok: false as const, message: "회원을 찾지 못했습니다." };
  }
  if (target.withdrawn_at || target.base_location === "탈퇴회원") {
    return { ok: false as const, message: "탈퇴한 회원은 정지 해제할 수 없습니다." };
  }
  if (!target.suspended_at) {
    return { ok: false as const, message: "이용정지 상태가 아닌 회원입니다." };
  }

  const { error: updateError } = await admin
    .from("profiles")
    .update({
      status: "approved",
      suspended_at: null,
      suspended_reason: null,
      suspended_by: null,
    })
    .eq("id", profileId);

  if (updateError) {
    console.error(`[admin] 정지 해제 실패 (${updateError.message})`);
    return { ok: false as const, message: "정지를 해제하지 못했습니다." };
  }

  const { error: historyError } = await admin
    .from("member_suspension_history")
    .update({
      unsuspended_at: nowKstIso(),
      unsuspended_by: session.user.id,
    })
    .eq("profile_id", profileId)
    .is("unsuspended_at", null);
  if (historyError) {
    console.error(`[admin] 정지 해제 이력 갱신 실패 (${historyError.message})`);
  }

  revalidatePath("/admin");
  revalidatePath("/market-direct");
  revalidatePath("/me");
  revalidatePath("/jobs");
  return { ok: true as const };
}
