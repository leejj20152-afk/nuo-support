"use server";

import { revalidatePath } from "next/cache";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { optionalHttpUrl } from "@/lib/validators";

const UUID_RE = /^[0-9a-f-]{36}$/i;

function adminDenied() {
  return { ok: false as const, message: "관리자만 소식을 관리할 수 있습니다." };
}

async function requireAdmin() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) return null;
  return session.user.id;
}

function parseNewsInput(input: {
  title?: string;
  tag?: string;
  linkUrl?: string;
  active?: boolean;
  sortOrder?: number;
}) {
  const title = (input.title ?? "").replace(/\s+/g, " ").trim();
  if (title.length < 1 || title.length > 80) {
    return { ok: false as const, message: "제목은 1~80자로 입력해 주세요." };
  }
  const tag = (input.tag ?? "").replace(/\s+/g, " ").trim();
  if (tag.length > 20) {
    return { ok: false as const, message: "태그는 20자 이하로 입력해 주세요." };
  }
  const link = optionalHttpUrl(input.linkUrl ?? "");
  if (!link.ok) return link;
  let sortOrder: number | null = null;
  if (input.sortOrder !== undefined) {
    if (!Number.isFinite(input.sortOrder)) {
      return { ok: false as const, message: "표시 순서는 숫자로 입력해 주세요." };
    }
    sortOrder = Math.trunc(input.sortOrder);
    if (sortOrder < 0 || sortOrder > 9999) {
      return { ok: false as const, message: "표시 순서는 0~9999 사이로 입력해 주세요." };
    }
  }
  return {
    ok: true as const,
    value: {
      title,
      tag: tag || null,
      link_url: link.value,
      active: input.active !== false,
      sort_order: sortOrder,
    },
  };
}

function refreshNews() {
  revalidatePath("/");
  revalidatePath("/admin/news");
  revalidatePath("/admin");
}

export async function savePosNews(input: {
  id?: string;
  title?: string;
  tag?: string;
  linkUrl?: string;
  active?: boolean;
  sortOrder?: number;
}) {
  const adminId = await requireAdmin();
  if (!adminId) return adminDenied();
  const parsed = parseNewsInput(input);
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  let sortOrder = parsed.value.sort_order;
  if (sortOrder === null) {
    const latest = await supabase
      .from("pos_news")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1);
    if (latest.error) {
      console.error(`[pos-news] 순서 계산 실패 (${latest.error.message})`);
      return { ok: false as const, message: "소식을 저장하지 못했습니다." };
    }
    sortOrder = Math.min(9999, (latest.data?.[0]?.sort_order ?? -1) + 1);
  }
  const payload = {
    title: parsed.value.title,
    tag: parsed.value.tag,
    link_url: parsed.value.link_url,
    active: parsed.value.active,
    sort_order: sortOrder,
  };
  if (input.id) {
    if (!UUID_RE.test(input.id)) return { ok: false as const, message: "소식을 찾지 못했습니다." };
    const { error } = await supabase.from("pos_news").update(payload).eq("id", input.id);
    if (error) {
      console.error(`[pos-news] 수정 실패 (${error.message})`);
      return { ok: false as const, message: "소식을 수정하지 못했습니다." };
    }
  } else {
    const { error } = await supabase.from("pos_news").insert({
      ...payload,
      created_by: adminId,
    });
    if (error) {
      console.error(`[pos-news] 등록 실패 (${error.message})`);
      return { ok: false as const, message: "소식을 등록하지 못했습니다." };
    }
  }

  refreshNews();
  return { ok: true as const, message: input.id ? "소식을 수정했습니다." : "소식을 등록했습니다." };
}

export async function setPosNewsActive(id: string, active: boolean) {
  const adminId = await requireAdmin();
  if (!adminId) return adminDenied();
  if (!UUID_RE.test(id)) return { ok: false as const, message: "소식을 찾지 못했습니다." };
  const supabase = await createClient();
  const { error } = await supabase.from("pos_news").update({ active }).eq("id", id);
  if (error) {
    console.error(`[pos-news] 노출 변경 실패 (${error.message})`);
    return { ok: false as const, message: "노출 상태를 바꾸지 못했습니다." };
  }
  refreshNews();
  return { ok: true as const, message: active ? "홈에 노출합니다." : "홈에서 숨겼습니다." };
}

export async function deletePosNews(id: string) {
  const adminId = await requireAdmin();
  if (!adminId) return adminDenied();
  if (!UUID_RE.test(id)) return { ok: false as const, message: "소식을 찾지 못했습니다." };
  const supabase = await createClient();
  const { error } = await supabase.from("pos_news").delete().eq("id", id);
  if (error) {
    console.error(`[pos-news] 삭제 실패 (${error.message})`);
    return { ok: false as const, message: "소식을 삭제하지 못했습니다." };
  }
  refreshNews();
  return { ok: true as const, message: "소식을 삭제했습니다." };
}

export async function movePosNews(id: string, direction: "up" | "down") {
  const adminId = await requireAdmin();
  if (!adminId) return adminDenied();
  if (!UUID_RE.test(id) || (direction !== "up" && direction !== "down")) {
    return { ok: false as const, message: "순서를 바꾸지 못했습니다." };
  }

  const supabase = await createClient();
  const listed = await supabase
    .from("pos_news")
    .select("id")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(100);
  if (listed.error) {
    console.error(`[pos-news] 순서 조회 실패 (${listed.error.message})`);
    return { ok: false as const, message: "순서를 바꾸지 못했습니다." };
  }

  const ids = (listed.data ?? []).map((row) => row.id);
  const index = ids.indexOf(id);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= ids.length) {
    return { ok: true as const, message: "이미 맨 끝 순서입니다." };
  }
  const next = ids.slice();
  const current = next[index];
  next[index] = next[swapWith];
  next[swapWith] = current;

  const updates = next.map((newsId, order) => supabase.from("pos_news").update({ sort_order: order }).eq("id", newsId));
  const results = await Promise.all(updates);
  const failed = results.find((result) => result.error);
  if (failed?.error) {
    console.error(`[pos-news] 순서 저장 실패 (${failed.error.message})`);
    return { ok: false as const, message: "순서를 저장하지 못했습니다." };
  }

  refreshNews();
  return { ok: true as const, message: "표시 순서를 바꿨습니다." };
}
