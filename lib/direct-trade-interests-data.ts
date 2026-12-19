import "server-only";

import { displayLabel, shortSido } from "@/lib/format";
import type {
  DirectTradeInterestItem,
  DirectTradeInterestViewerState,
} from "@/lib/direct-trade-interests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { MemberType } from "@/lib/types";

const UUID_RE = /^[0-9a-f-]{36}$/i;

export function isDirectTradeInterestsTableMissing(message: string, code?: string) {
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("direct_trade_interests")
  );
}

export async function getViewerDirectTradeInterest(
  postId: string,
  buyerId: string | null,
): Promise<DirectTradeInterestViewerState> {
  if (!buyerId || !UUID_RE.test(postId) || !UUID_RE.test(buyerId)) {
    return { applied: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("direct_trade_interests")
    .select("id")
    .eq("post_id", postId)
    .eq("buyer_id", buyerId)
    .maybeSingle();

  if (error) {
    if (!isDirectTradeInterestsTableMissing(error.message, error.code)) {
      console.error(`[direct-trade] 구매희망 본인 신청 조회 실패 (${error.message})`);
    }
    return { applied: false };
  }

  return { applied: Boolean(data?.id) };
}

export async function listDirectTradeInterestsForSeller(options: {
  postId: string;
  sellerId: string;
  viewerId: string | null;
  isAdmin: boolean;
}): Promise<DirectTradeInterestItem[]> {
  if (!UUID_RE.test(options.postId)) return [];
  const canViewList =
    options.isAdmin || Boolean(options.viewerId && options.viewerId === options.sellerId);
  if (!canViewList) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("direct_trade_interests")
    .select("id, buyer_id, note, created_at")
    .eq("post_id", options.postId)
    .order("created_at", { ascending: false });

  if (error) {
    if (!isDirectTradeInterestsTableMissing(error.message, error.code)) {
      console.error(`[direct-trade] 구매희망자 목록 조회 실패 (${error.message})`);
    }
    return [];
  }

  const rows = (data ?? []) as Array<{
    id: string;
    buyer_id: string;
    note: string | null;
    created_at: string;
  }>;
  if (rows.length === 0) return [];

  const chronological = [...rows].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  );
  const sequenceMap = new Map<string, number>();
  chronological.forEach((row, index) => {
    sequenceMap.set(row.id, index + 1);
  });

  const admin = createAdminClient();
  const buyerIds = Array.from(new Set(rows.map((row) => row.buyer_id)));
  const profileMap = new Map<
    string,
    {
      member_type: MemberType;
      company_name: string;
      contact_name: string;
      phone: string | null;
      id_photo_path?: string | null;
      id_photo_kind?: string | null;
    }
  >();
  const regionMap = new Map<string, string[]>();

  if (admin && buyerIds.length > 0) {
    const primary = await admin
      .from("profiles")
      .select("id, member_type, company_name, contact_name, phone, id_photo_path, id_photo_kind")
      .in("id", buyerIds);

    let profiles = (primary.data ?? []) as Array<{
      id: string;
      member_type: MemberType;
      company_name: string;
      contact_name: string;
      phone: string | null;
      id_photo_path?: string | null;
      id_photo_kind?: string | null;
    }>;

    if (
      primary.error &&
      (primary.error.code === "42703" ||
        primary.error.code === "PGRST204" ||
        primary.error.message.includes("id_photo"))
    ) {
      const fallback = await admin
        .from("profiles")
        .select("id, member_type, company_name, contact_name, phone")
        .in("id", buyerIds);
      profiles = (fallback.data ?? []) as typeof profiles;
    }

    for (const profile of profiles) {
      profileMap.set(profile.id, profile);
    }

    const { data: regionRows } = await admin
      .from("profile_regions")
      .select("profile_id, sido")
      .in("profile_id", buyerIds);
    for (const row of (regionRows ?? []) as Array<{ profile_id: string; sido: string }>) {
      const short = shortSido(row.sido);
      if (!short) continue;
      const list = regionMap.get(row.profile_id) ?? [];
      if (!list.includes(short)) list.push(short);
      regionMap.set(row.profile_id, list);
    }
  }

  return rows.map((row) => {
    const profile = profileMap.get(row.buyer_id);
    const label = profile
      ? displayLabel(profile.member_type, profile.company_name, profile.contact_name)
      : "회원";
    const regions = regionMap.get(row.buyer_id) ?? [];
    const photoPath =
      typeof profile?.id_photo_path === "string" ? profile.id_photo_path.trim() : "";
    const hasLogo =
      Boolean(photoPath) &&
      profile?.member_type !== "freelancer" &&
      (profile?.id_photo_kind === "company_logo" || photoPath.includes("/company-logo-"));

    return {
      id: row.id,
      buyerId: row.buyer_id,
      buyerLabel: label,
      buyerRegion:
        regions.length <= 3
          ? regions.join(" · ")
          : `${regions.slice(0, 3).join(" · ")} 외 ${regions.length - 3}곳`,
      buyerHasLogo: hasLogo,
      phone: (profile?.phone ?? "").trim(),
      note: (row.note ?? "").trim(),
      createdAt: row.created_at,
      sequence: sequenceMap.get(row.id) ?? 0,
    };
  });
}

export async function countDirectTradeInterestsForSellerPosts(
  sellerId: string,
  postIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!UUID_RE.test(sellerId) || postIds.length === 0) return counts;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("direct_trade_interests")
    .select("post_id")
    .in("post_id", postIds);

  if (error) {
    if (!isDirectTradeInterestsTableMissing(error.message, error.code)) {
      console.error(`[direct-trade] 구매희망 건수 조회 실패 (${error.message})`);
    }
    return counts;
  }

  for (const row of (data ?? []) as Array<{ post_id: string }>) {
    counts.set(row.post_id, (counts.get(row.post_id) ?? 0) + 1);
  }
  return counts;
}
