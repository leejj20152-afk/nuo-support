import "server-only";

import { displayLabel, shortSido } from "@/lib/format";
import type {
  DirectTradeBuyerCandidate,
  DirectTradeRatingRecord,
  DirectTradeSellerRatingStats,
} from "@/lib/direct-trade-ratings";
import { isDirectTradeSellerVisible } from "@/lib/member-access";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MemberType } from "@/lib/types";

const UUID_RE = /^[0-9a-f-]{36}$/i;

export function isDirectTradeRatingsTableMissing(message: string, code?: string) {
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("direct_trade_ratings")
  );
}

export function isMissingDirectTradeBuyerColumn(message: string, code?: string) {
  return (
    (code === "42703" || code === "PGRST204" || message.includes("buyer_id")) &&
    message.includes("buyer_id")
  );
}

export async function getDirectTradeRatingStatsBySellerIds(
  sellerIds: string[],
): Promise<Map<string, DirectTradeSellerRatingStats>> {
  const stats = new Map<string, DirectTradeSellerRatingStats>();
  const uniqueIds = Array.from(new Set(sellerIds.filter((id) => UUID_RE.test(id))));
  if (uniqueIds.length === 0) return stats;

  const admin = createAdminClient();
  if (!admin) return stats;

  const { data, error } = await admin
    .from("direct_trade_ratings")
    .select("seller_id, score")
    .in("seller_id", uniqueIds);

  if (error) {
    if (!isDirectTradeRatingsTableMissing(error.message, error.code)) {
      console.error(`[direct-trade] 평점 집계 실패 (${error.message})`);
    }
    return stats;
  }

  const totals = new Map<string, { sum: number; count: number }>();
  for (const row of (data ?? []) as Array<{ seller_id: string; score: number }>) {
    const score = Number(row.score);
    if (!Number.isFinite(score) || score < 1 || score > 10) continue;
    const current = totals.get(row.seller_id) ?? { sum: 0, count: 0 };
    current.sum += score;
    current.count += 1;
    totals.set(row.seller_id, current);
  }

  for (const [sellerId, total] of totals) {
    stats.set(sellerId, {
      average: Math.round((total.sum / total.count) * 10) / 10,
      count: total.count,
    });
  }
  return stats;
}

export async function getDirectTradeRatingForPost(
  postId: string,
): Promise<DirectTradeRatingRecord | null> {
  if (!UUID_RE.test(postId)) return null;
  const admin = createAdminClient();
  if (!admin) return null;

  const { data, error } = await admin
    .from("direct_trade_ratings")
    .select("score, comment, created_at, is_auto_rated")
    .eq("post_id", postId)
    .maybeSingle();

  if (error) {
    if (!isDirectTradeRatingsTableMissing(error.message, error.code)) {
      console.error(`[direct-trade] 게시글 평점 조회 실패 (${error.message})`);
    }
    return null;
  }
  if (!data) return null;

  const row = data as {
    score: number;
    comment: string | null;
    created_at: string;
    is_auto_rated: boolean;
  };
  return {
    score: Number(row.score),
    comment: row.comment,
    createdAt: row.created_at,
    isAutoRated: Boolean(row.is_auto_rated),
  };
}

export async function searchApprovedDirectTradeBuyers(options: {
  query: string;
  excludeIds: string[];
}): Promise<DirectTradeBuyerCandidate[]> {
  const query = options.query.replace(/\s+/g, " ").trim();
  if (query.length < 1) return [];

  const admin = createAdminClient();
  if (!admin) return [];

  const exclude = new Set(options.excludeIds.filter((id) => UUID_RE.test(id)));
  const pattern = `%${query.replace(/[%_,]/g, "")}%`;

  const primary = await admin
    .from("profiles")
    .select("id, member_type, company_name, contact_name, status, is_admin, withdrawn_at, suspended_at")
    .is("withdrawn_at", null)
    .or(`company_name.ilike.${pattern},contact_name.ilike.${pattern}`)
    .limit(20);

  let rows = (primary.data ?? []) as Array<{
    id: string;
    member_type: MemberType;
    company_name: string;
    contact_name: string;
    status?: string | null;
    is_admin?: boolean | null;
    withdrawn_at?: string | null;
    suspended_at?: string | null;
  }>;

  if (
    primary.error &&
    (primary.error.code === "42703" ||
      primary.error.code === "PGRST204" ||
      primary.error.message.includes("suspended_at"))
  ) {
    const fallback = await admin
      .from("profiles")
      .select("id, member_type, company_name, contact_name, status, is_admin, withdrawn_at")
      .is("withdrawn_at", null)
      .or(`company_name.ilike.${pattern},contact_name.ilike.${pattern}`)
      .limit(20);
    rows = (fallback.data ?? []) as typeof rows;
  } else if (primary.error) {
    console.error(`[direct-trade] 구매 회원 검색 실패 (${primary.error.message})`);
    return [];
  }

  const visible = rows.filter(
    (row) => !exclude.has(row.id) && isDirectTradeSellerVisible(row),
  );
  if (visible.length === 0) return [];

  const regionMap = new Map<string, string[]>();
  const { data: regionRows } = await admin
    .from("profile_regions")
    .select("profile_id, sido")
    .in(
      "profile_id",
      visible.map((row) => row.id),
    );
  for (const row of (regionRows ?? []) as Array<{ profile_id: string; sido: string }>) {
    const short = shortSido(row.sido);
    if (!short) continue;
    const list = regionMap.get(row.profile_id) ?? [];
    if (!list.includes(short)) list.push(short);
    regionMap.set(row.profile_id, list);
  }

  return visible.slice(0, 8).map((row) => {
    const regions = regionMap.get(row.id) ?? [];
    return {
      id: row.id,
      label: displayLabel(row.member_type, row.company_name, row.contact_name),
      region:
        regions.length <= 3
          ? regions.join(" · ")
          : `${regions.slice(0, 3).join(" · ")} 외 ${regions.length - 3}곳`,
    };
  });
}

export async function loadApprovedBuyerProfile(buyerId: string) {
  if (!UUID_RE.test(buyerId)) return null;
  const admin = createAdminClient();
  if (!admin) return null;

  const primary = await admin
    .from("profiles")
    .select("id, member_type, company_name, contact_name, status, is_admin, withdrawn_at, suspended_at")
    .eq("id", buyerId)
    .maybeSingle();

  let row = primary.data as {
    id: string;
    member_type: MemberType;
    company_name: string;
    contact_name: string;
    status?: string | null;
    is_admin?: boolean | null;
    withdrawn_at?: string | null;
    suspended_at?: string | null;
  } | null;

  if (
    primary.error &&
    (primary.error.code === "42703" ||
      primary.error.code === "PGRST204" ||
      primary.error.message.includes("suspended_at"))
  ) {
    const fallback = await admin
      .from("profiles")
      .select("id, member_type, company_name, contact_name, status, is_admin, withdrawn_at")
      .eq("id", buyerId)
      .maybeSingle();
    row = fallback.data as typeof row;
  }

  if (!row || !isDirectTradeSellerVisible(row)) return null;
  return {
    id: row.id,
    label: displayLabel(row.member_type, row.company_name, row.contact_name),
  };
}
