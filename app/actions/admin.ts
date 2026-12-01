"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { ADMIN_JOB_DELETE_CONFIRM_TEXT } from "@/lib/admin-constants";
import { getSessionContext } from "@/lib/session";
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

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("review_member", {
    p_profile_id: profileId,
    p_status: status,
  });
  if (error) return { ok: false as const, message: "처리하지 못했습니다." };

  const body = (data ?? {}) as { ok?: boolean; code?: string };
  if (!body.ok) {
    if (body.code === "self") return { ok: false as const, message: "본인 계정은 여기서 변경할 수 없습니다." };
    return { ok: false as const, message: "대상을 찾지 못했거나 권한이 없습니다." };
  }

  revalidatePath("/admin");
  revalidatePath("/me");
  return { ok: true as const };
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
