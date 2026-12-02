import "server-only";

import type { PosNewsItem, PosNewsTickerItem } from "@/lib/pos-news";
import { createClient } from "@/lib/supabase/server";

function isMissingTable(message: string, code?: string) {
  return code === "42P01" || code === "PGRST205" || message.includes("pos_news");
}

export async function listActivePosNews(): Promise<PosNewsTickerItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_news")
    .select("id, title, tag, link_url")
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(40);

  if (error) {
    if (!isMissingTable(error.message, error.code)) {
      console.error(`[pos-news] 노출 소식 조회 실패 (${error.message})`);
    }
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    tag: row.tag,
    linkUrl: row.link_url,
  }));
}

export async function listAdminPosNews(): Promise<{ items: PosNewsItem[]; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pos_news")
    .select("id, title, tag, link_url, active, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(100);

  if (error) {
    console.error(`[pos-news] 관리 목록 조회 실패 (${error.message})`);
    return {
      items: [],
      error: isMissingTable(error.message, error.code)
        ? "소식 저장 테이블이 아직 없습니다."
        : "소식 목록을 불러오지 못했습니다.",
    };
  }

  return {
    items: (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      tag: row.tag,
      linkUrl: row.link_url,
      active: row.active,
      sortOrder: row.sort_order,
    })),
    error: null,
  };
}
