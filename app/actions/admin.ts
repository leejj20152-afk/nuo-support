"use server";

import { revalidatePath, revalidateTag } from "next/cache";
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
