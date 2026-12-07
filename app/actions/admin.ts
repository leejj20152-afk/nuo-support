"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { ADMIN_JOB_DELETE_CONFIRM_TEXT, ADMIN_MEMBER_NORMAL_WITHDRAW_CONFIRM, ADMIN_MEMBER_PERMANENT_WITHDRAW_CONFIRM } from "@/lib/admin-constants";
import { listCrewByMemberIds, removeCrewForMember } from "@/lib/crew-data";
import { ID_PHOTO_BUCKET } from "@/lib/id-photo";
import { nowKstIso } from "@/lib/kst";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { optionalHttpUrl } from "@/lib/validators";

export async function reviewMember(profileId: string, status: "approved" | "rejected") {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 처리할 수 있습니다." };
  }
  if (status !== "approved" && status !== "rejected") {
    return { ok: false as const, message: "처리 상태가 올바르지 않습니다." };
  }

  // 연대(귀속) 가입자는 최초 가입자의 승인·연대책임 동의로만 가입이 진행됩니다. 관리자 일반 승인은 막습니다.
  const [crewRecord] = await listCrewByMemberIds([profileId]);
  if (crewRecord && crewRecord.status === "pending" && status === "approved") {
    return {
      ok: false as const,
      message: `연대 가입자는 최초가입자(${crewRecord.companyName})의 승인과 연대책임 동의로만 가입이 진행됩니다. 최초가입자에게 승인 요청을 안내해 주세요. 부적합한 신청이면 거절할 수 있습니다.`,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("review_member", {
    p_profile_id: profileId,
    p_status: status,
  });
  if (error) return { ok: false as const, message: "처리하지 못했습니다." };

  const body = (data ?? {}) as { ok?: boolean; code?: string };
  if (!body.ok) {
    if (body.code === "self") return { ok: false as const, message: "본인 계정은 여기서 변경할 수 없습니다." };
    if (body.code === "not_pending") {
      return { ok: false as const, message: "승인 대기 회원만 승인하거나 거절할 수 있습니다." };
    }
    if (body.code === "withdrawn") {
      return { ok: false as const, message: "이미 탈퇴한 회원은 승인하거나 거절할 수 없습니다." };
    }
    return { ok: false as const, message: "대상을 찾지 못했거나 권한이 없습니다." };
  }

  // 거절된 연대 가입자는 연대 신청도 함께 해제합니다.
  if (status === "rejected" && crewRecord) {
    await removeCrewForMember(profileId);
  }

  // 승인 시 이메일 인증도 함께 완료해 인증 메일 미수신으로 로그인이 막히지 않게 합니다.
  if (status === "approved") {
    const admin = createAdminClient();
    if (admin) {
      const { error: confirmErr } = await admin.auth.admin.updateUserById(profileId, { email_confirm: true });
      if (confirmErr) {
        console.error(`[admin:reviewMember] 이메일 인증 자동 완료 실패 message=${confirmErr.message} user=${profileId}`);
      }
    }
  }

  revalidatePath("/admin");
  revalidatePath("/me");
  return { ok: true as const };
}

const ADMIN_WITHDRAW_REJECTIONS: Record<string, string> = {
  unauthenticated: "로그인한 뒤 다시 시도해 주세요.",
  forbidden: "관리자만 회원을 탈퇴 처리할 수 있습니다.",
  self: "본인 계정은 여기서 탈퇴 처리할 수 없습니다.",
  not_found: "회원을 찾지 못했습니다.",
  admin_target: "관리자 계정은 여기서 탈퇴 처리할 수 없습니다.",
  already_withdrawn: "이미 탈퇴한 회원입니다.",
  bad_mode: "탈퇴 유형이 올바르지 않습니다.",
  no_business_number: "사업자번호가 없어 영구탈퇴할 수 없습니다. 일반탈퇴를 사용해 주세요.",
  phone_unavailable: "임시 연락처를 만들지 못해 탈퇴를 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.",
};

/**
 * 관리자 회원 탈퇴.
 * normal: 계정·사업자번호를 해제해 이후 같은 번호로 다시 가입할 수 있습니다.
 * permanent: 탈퇴와 함께 사업자번호 10자리를 영구 가입 차단 목록에 남깁니다.
 */
export async function adminWithdrawMember(
  profileId: string,
  mode: "normal" | "permanent",
  confirmText: string,
  reason?: string,
) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: ADMIN_WITHDRAW_REJECTIONS.forbidden };
  }
  const expected =
    mode === "permanent" ? ADMIN_MEMBER_PERMANENT_WITHDRAW_CONFIRM : ADMIN_MEMBER_NORMAL_WITHDRAW_CONFIRM;
  if (mode !== "normal" && mode !== "permanent") {
    return { ok: false as const, message: ADMIN_WITHDRAW_REJECTIONS.bad_mode };
  }
  if (confirmText.trim() !== expected) {
    return {
      ok: false as const,
      message: `실수 방지를 위해 확인 입력란에 '${expected}'를 정확히 입력해 주세요.`,
    };
  }
  if (!/^[0-9a-f-]{36}$/i.test(profileId)) {
    return { ok: false as const, message: ADMIN_WITHDRAW_REJECTIONS.not_found };
  }
  if (profileId === session.user.id) {
    return { ok: false as const, message: ADMIN_WITHDRAW_REJECTIONS.self };
  }
  const cleanedReason = (reason ?? "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim().slice(0, 200);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_withdraw_member", {
    p_profile_id: profileId,
    p_mode: mode,
    p_reason: cleanedReason || null,
  });
  if (error) {
    console.error(`[admin:withdrawMember] RPC failed (${error.message}) profile=${profileId} mode=${mode}`);
    return { ok: false as const, message: "탈퇴 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as { ok?: boolean; code?: string; old_photo_path?: string | null };
  if (!body.ok) {
    return {
      ok: false as const,
      message: ADMIN_WITHDRAW_REJECTIONS[body.code ?? ""] ?? "탈퇴 처리하지 못했습니다.",
    };
  }

  await releaseWithdrawnLogin(profileId, body.old_photo_path ?? null);
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/me");
  revalidatePath("/jobs");
  return {
    ok: true as const,
    message:
      mode === "permanent"
        ? "영구탈퇴 처리했습니다. 이 사업자번호로는 다시 가입할 수 없습니다."
        : "일반탈퇴 처리했습니다. 같은 사업자번호와 계정으로 다시 가입 신청할 수 있습니다.",
  };
}

async function releaseWithdrawnLogin(profileId: string, photoPath: string | null) {
  const admin = createAdminClient();
  if (!admin) return;

  try {
    const pathsToRemove = new Set<string>();
    if (photoPath) pathsToRemove.add(photoPath);
    const { data: listed } = await admin.storage.from(ID_PHOTO_BUCKET).list(profileId);
    for (const file of listed ?? []) {
      if (file.name) pathsToRemove.add(`${profileId}/${file.name}`);
    }
    if (pathsToRemove.size > 0) {
      await admin.storage.from(ID_PHOTO_BUCKET).remove(Array.from(pathsToRemove));
    }
  } catch (storageErr) {
    console.warn("[admin:withdraw] 스토리지 정리 중 경미한 오류:", storageErr);
  }

  try {
    await admin.from("push_subscriptions").delete().eq("profile_id", profileId);
  } catch (pushErr) {
    console.warn("[admin:withdraw] 푸시 구독 정리 중 경미한 오류:", pushErr);
  }

  try {
    await admin.auth.admin.updateUserById(profileId, {
      email: `withdrawn-${profileId}-${Date.now()}@withdrawn.nuo.local`,
      password: `${crypto.randomUUID()}Aa1!`,
      ban_duration: "876000h",
      user_metadata: {
        withdrawn: true,
        withdrawn_at: nowKstIso(),
      },
    });
  } catch (authErr) {
    console.warn("[admin:withdraw] Auth 계정 비식별화 중 경미한 오류:", authErr);
  }
}

const ADMIN_DELETE_REJECTIONS: Record<string, string> = {
  unauthenticated: "로그인한 뒤 다시 시도해 주세요.",
  forbidden: "관리자만 의뢰를 영구삭제할 수 있습니다.",
  not_found: "이미 삭제되었거나 존재하지 않는 의뢰입니다.",
};

/**
 * 관리자 전용 의뢰 영구삭제. 상태(요청중·진행중·완료)와 관계없이 jobs 행과 작업희망·평점을 삭제하고,
 * 포인트 원장은 job 연결만 해제해 보존합니다. 삭제 시점 스냅샷은 admin_job_deletions에 남습니다.
 */
export async function adminDeleteJob(jobId: string, confirmText: string, reason?: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: ADMIN_DELETE_REJECTIONS.forbidden };
  }
  if (confirmText.trim() !== ADMIN_JOB_DELETE_CONFIRM_TEXT) {
    return {
      ok: false as const,
      message: `실수 방지를 위해 확인 입력란에 '${ADMIN_JOB_DELETE_CONFIRM_TEXT}'를 정확히 입력해 주세요.`,
    };
  }
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
    return { ok: false as const, message: ADMIN_DELETE_REJECTIONS.not_found };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_delete_job", {
    p_job_id: jobId,
    p_reason: (reason ?? "").trim().slice(0, 300) || null,
  });
  if (error) {
    console.error(`[admin:deleteJob] RPC failed (${error.message}) job=${jobId}`);
    return { ok: false as const, message: "영구삭제 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." };
  }
  const body = (data ?? {}) as { ok?: boolean; code?: string };
  if (!body.ok) {
    return {
      ok: false as const,
      message: ADMIN_DELETE_REJECTIONS[body.code ?? ""] ?? "영구삭제하지 못했습니다.",
    };
  }

  revalidatePath("/");
  revalidatePath("/jobs");
  revalidatePath("/me");
  revalidatePath("/admin");
  revalidatePath("/admin/jobs");
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true as const, message: "의뢰를 영구삭제했습니다." };
}

export async function saveBanner(input: {
  slot: "top" | "bottom";
  title: string;
  body: string;
  imageUrl: string;
  linkUrl: string;
  active: boolean;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 배너를 수정할 수 있습니다." };
  }
  if (input.slot !== "top" && input.slot !== "bottom") {
    return { ok: false as const, message: "배너 위치가 올바르지 않습니다." };
  }

  const title = input.title.trim();
  const body = input.body.trim();
  if (title.length > 40) return { ok: false as const, message: "배너 제목은 40자 이하로 입력해 주세요." };
  if (body.length > 120) return { ok: false as const, message: "배너 문구는 120자 이하로 입력해 주세요." };

  const image = optionalHttpUrl(input.imageUrl);
  if (!image.ok) return image;
  const link = optionalHttpUrl(input.linkUrl);
  if (!link.ok) return link;

  const supabase = await createClient();
  const { error } = await supabase
    .from("banners")
    .update({
      title,
      body,
      image_url: image.value,
      link_url: link.value,
      active: input.active && Boolean(title || body || image.value),
    })
    .eq("slot", input.slot);

  if (error) return { ok: false as const, message: "배너를 저장하지 못했습니다." };
  revalidateTag("banners", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/admin");
  return { ok: true as const };
}
