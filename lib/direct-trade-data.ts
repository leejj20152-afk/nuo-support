import "server-only";

import { after } from "next/server";
import {
  DIRECT_TRADE_BUCKET,
  DIRECT_TRADE_CATEGORIES,
  DIRECT_TRADE_CONDITIONS,
  DIRECT_TRADE_METHODS,
  DIRECT_TRADE_SOLD_RETENTION_DAYS,
  DIRECT_TRADE_STATUSES,
  extractDirectTradeStoragePath,
  isDirectTradeCategory,
  isDirectTradeCondition,
  isDirectTradeMethod,
  isDirectTradeStatus,
  MAX_DIRECT_TRADE_IMAGES,
  type DirectTradeDetail,
  type DirectTradeInquiry,
  type DirectTradeSummary,
} from "@/lib/direct-trade";
import { displayLabel, shortSido } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { MemberType } from "@/lib/types";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const RETENTION_MS = DIRECT_TRADE_SOLD_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const OPPORTUNISTIC_PURGE_INTERVAL_MS = 30 * 60 * 1000;
let lastOpportunisticPurgeAtMs = 0;

const SUMMARY_COLUMNS_WITH_COMPLETED =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, image_urls, status, completed_at, created_at, updated_at";
const SUMMARY_COLUMNS_LEGACY =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, image_urls, status, created_at, updated_at";

const DETAIL_COLUMNS_WITH_COMPLETED =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, description, image_urls, status, completed_at, created_at, updated_at";
const DETAIL_COLUMNS_LEGACY =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, description, image_urls, status, created_at, updated_at";

type RawDirectTradeRow = {
  id: string;
  seller_id: string;
  seller_label: string | null;
  title: string;
  category: string;
  item_condition: string;
  is_free: boolean;
  price: number;
  sido: string;
  sigungu: string;
  trade_method: string;
  description?: string;
  image_urls: string[] | null;
  status: string;
  completed_at?: string | null;
  created_at: string;
  updated_at?: string;
};

type RawInquiryRow = {
  id: string;
  post_id: string;
  buyer_id: string;
  buyer_label: string | null;
  message: string;
  offer_price: number | null;
  created_at: string;
};

export function isDirectTradeTableMissing(message: string, code?: string) {
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("direct_trade_posts") ||
    message.includes("direct_trade_inquiries")
  );
}

export function isMissingCompletedAtColumn(message: string, code?: string) {
  return (
    (code === "42703" || code === "PGRST204" || message.includes("completed_at")) &&
    message.includes("completed_at")
  );
}

function resolveSoldCompletedAt(row: RawDirectTradeRow): string | null {
  if (row.status !== "sold") return null;
  return row.completed_at ?? row.updated_at ?? row.created_at ?? null;
}

function isExpiredSoldRow(row: RawDirectTradeRow, nowMs = Date.now()): boolean {
  if (row.status !== "sold") return false;
  const completedIso = resolveSoldCompletedAt(row);
  if (!completedIso) return false;
  const completedMs = Date.parse(completedIso);
  if (!Number.isFinite(completedMs)) return false;
  return nowMs - completedMs >= RETENTION_MS;
}

export async function removeDirectTradeStorageFiles(urls: string[]) {
  if (!Array.isArray(urls) || urls.length === 0) return 0;
  const paths = Array.from(
    new Set(
      urls
        .map((url) => extractDirectTradeStoragePath(url))
        .filter((p): p is string => Boolean(p)),
    ),
  );
  if (paths.length === 0) return 0;

  const admin = createAdminClient();
  if (!admin) return 0;

  const { error } = await admin.storage.from(DIRECT_TRADE_BUCKET).remove(paths);
  if (error) {
    console.error(`[direct-trade] 스토리지 파일 정리 오류 (${error.message})`);
    return 0;
  }
  return paths.length;
}

/**
 * 거래완료 후 3개월(90일)이 경과한 직거래 게시글을 완료 시각 오래된 순으로 순차 자동 영구 삭제합니다.
 * - 첨부 이미지(direct-trade-media) 삭제 + 게시글 삭제(문의 내역 CASCADE 삭제)
 */
export async function purgeExpiredDirectTradePosts(options?: {
  batchLimit?: number;
}): Promise<{
  ok: boolean;
  purgedPosts: number;
  removedImages: number;
}> {
  const admin = createAdminClient();
  if (!admin) {
    return { ok: false, purgedPosts: 0, removedImages: 0 };
  }

  const batchLimit = Math.min(Math.max(options?.batchLimit ?? 50, 1), 200);
  const cutoffIso = new Date(Date.now() - RETENTION_MS).toISOString();

  type PurgeCandidate = {
    id: string;
    image_urls: string[] | null;
    completed_at?: string | null;
    updated_at?: string | null;
  };

  let candidates: PurgeCandidate[] = [];

  const withCompleted = await admin
    .from("direct_trade_posts")
    .select("id, image_urls, completed_at, updated_at")
    .eq("status", "sold")
    .or(`completed_at.lt.${cutoffIso},and(completed_at.is.null,updated_at.lt.${cutoffIso})`)
    .order("completed_at", { ascending: true, nullsFirst: true })
    .order("updated_at", { ascending: true })
    .limit(batchLimit);

  if (withCompleted.error) {
    if (isDirectTradeTableMissing(withCompleted.error.message, withCompleted.error.code)) {
      return { ok: true, purgedPosts: 0, removedImages: 0 };
    }
    if (isMissingCompletedAtColumn(withCompleted.error.message, withCompleted.error.code)) {
      const legacy = await admin
        .from("direct_trade_posts")
        .select("id, image_urls, updated_at")
        .eq("status", "sold")
        .lt("updated_at", cutoffIso)
        .order("updated_at", { ascending: true })
        .limit(batchLimit);

      if (legacy.error) {
        console.error(`[direct-trade] 만료 게시글 조회 실패 (${legacy.error.message})`);
        return { ok: false, purgedPosts: 0, removedImages: 0 };
      }
      candidates = (legacy.data ?? []) as PurgeCandidate[];
    } else {
      console.error(`[direct-trade] 만료 게시글 조회 실패 (${withCompleted.error.message})`);
      return { ok: false, purgedPosts: 0, removedImages: 0 };
    }
  } else {
    candidates = (withCompleted.data ?? []) as PurgeCandidate[];
  }

  if (candidates.length === 0) {
    return { ok: true, purgedPosts: 0, removedImages: 0 };
  }

  let purgedPosts = 0;
  let removedImages = 0;

  // 오래된 거래완료 건부터 순차 영구 삭제
  for (const item of candidates) {
    const urls = Array.isArray(item.image_urls) ? item.image_urls.filter(Boolean) : [];
    if (urls.length > 0) {
      removedImages += await removeDirectTradeStorageFiles(urls);
    }

    const { error: deleteErr } = await admin
      .from("direct_trade_posts")
      .delete()
      .eq("id", item.id)
      .eq("status", "sold");

    if (!deleteErr) {
      purgedPosts += 1;
    } else {
      console.error(`[direct-trade] 만료 게시글 영구 삭제 실패 (${deleteErr.message})`);
    }
  }

  return { ok: true, purgedPosts, removedImages };
}

export function triggerOpportunisticDirectTradePurge() {
  const now = Date.now();
  if (now - lastOpportunisticPurgeAtMs < OPPORTUNISTIC_PURGE_INTERVAL_MS) return;
  lastOpportunisticPurgeAtMs = now;
  try {
    after(async () => {
      try {
        await purgeExpiredDirectTradePosts({ batchLimit: 30 });
      } catch (err) {
        console.error("[direct-trade] 백그라운드 만료 정리 오류:", err);
      }
    });
  } catch {
    // 요청 컨텍스트 외부 호출 시 안전하게 무시
  }
}

export async function listDirectTradePosts(options?: {
  limit?: number;
}): Promise<{
  posts: DirectTradeSummary[];
  schemaReady: boolean;
  error: string | null;
}> {
  triggerOpportunisticDirectTradePurge();

  const limit = Math.min(Math.max(options?.limit ?? 200, 1), 500);
  const admin = createAdminClient();
  const client = admin ?? (await createClient());

  const primaryList = await client
    .from("direct_trade_posts")
    .select(SUMMARY_COLUMNS_WITH_COMPLETED)
    .order("created_at", { ascending: false })
    .limit(limit);

  let rawData: RawDirectTradeRow[] | null =
    (primaryList.data as unknown as RawDirectTradeRow[] | null) ?? null;
  let error = primaryList.error;

  if (error && isMissingCompletedAtColumn(error.message, error.code)) {
    const fallback = await client
      .from("direct_trade_posts")
      .select(SUMMARY_COLUMNS_LEGACY)
      .order("created_at", { ascending: false })
      .limit(limit);
    rawData = (fallback.data as unknown as RawDirectTradeRow[] | null) ?? null;
    error = fallback.error;
  }

  if (error) {
    if (isDirectTradeTableMissing(error.message, error.code)) {
      return { posts: [], schemaReady: false, error: null };
    }
    console.error(`[direct-trade] 목록 조회 실패 (${error.message})`);
    return { posts: [], schemaReady: true, error: "직거래 목록을 불러오지 못했습니다." };
  }

  const nowMs = Date.now();
  const rows = (rawData ?? []).filter((row) => !isExpiredSoldRow(row, nowMs));
  if (rows.length === 0) {
    return { posts: [], schemaReady: true, error: null };
  }

  const sellerMap = new Map<string, string>();
  if (admin) {
    const sellerIds = Array.from(new Set(rows.map((r) => r.seller_id).filter(Boolean)));
    if (sellerIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, member_type, company_name, contact_name")
        .in("id", sellerIds);
      for (const p of (profiles ?? []) as Array<{
        id: string;
        member_type: MemberType;
        company_name: string;
        contact_name: string;
      }>) {
        sellerMap.set(p.id, displayLabel(p.member_type, p.company_name, p.contact_name));
      }
    }
  }

  const posts: DirectTradeSummary[] = rows.map((row) => {
    const images = Array.isArray(row.image_urls)
      ? row.image_urls.filter(Boolean).slice(0, MAX_DIRECT_TRADE_IMAGES)
      : [];
    return {
      id: row.id,
      sellerId: row.seller_id,
      sellerLabel: sellerMap.get(row.seller_id) || row.seller_label?.trim() || "회원",
      title: row.title,
      category: isDirectTradeCategory(row.category)
        ? row.category
        : DIRECT_TRADE_CATEGORIES[4],
      itemCondition: isDirectTradeCondition(row.item_condition)
        ? row.item_condition
        : DIRECT_TRADE_CONDITIONS[1],
      isFree: Boolean(row.is_free) || row.price <= 0,
      price: Math.max(0, row.price ?? 0),
      sido: row.sido,
      sigungu: row.sigungu || "전체",
      tradeMethod: isDirectTradeMethod(row.trade_method)
        ? row.trade_method
        : DIRECT_TRADE_METHODS[0],
      thumbnailUrl: images[0] ?? null,
      imageCount: images.length,
      status: isDirectTradeStatus(row.status) ? row.status : DIRECT_TRADE_STATUSES[0],
      completedAt: resolveSoldCompletedAt(row),
      createdAt: row.created_at,
    };
  });

  return { posts, schemaReady: true, error: null };
}

export async function getDirectTradeDetail(
  id: string,
  viewer: {
    userId: string | null;
    approved: boolean;
    isAdmin: boolean;
  },
): Promise<{
  post: DirectTradeDetail | null;
  inquiries: DirectTradeInquiry[];
  schemaReady: boolean;
  error: string | null;
}> {
  if (!UUID_RE.test(id)) {
    return { post: null, inquiries: [], schemaReady: true, error: null };
  }

  const admin = createAdminClient();
  const userClient = await createClient();
  const readClient = admin ?? userClient;

  const primaryDetail = await readClient
    .from("direct_trade_posts")
    .select(DETAIL_COLUMNS_WITH_COMPLETED)
    .eq("id", id)
    .maybeSingle();

  let rowData: RawDirectTradeRow | null =
    (primaryDetail.data as unknown as RawDirectTradeRow | null) ?? null;
  let error = primaryDetail.error;

  if (error && isMissingCompletedAtColumn(error.message, error.code)) {
    const fallback = await readClient
      .from("direct_trade_posts")
      .select(DETAIL_COLUMNS_LEGACY)
      .eq("id", id)
      .maybeSingle();
    rowData = (fallback.data as unknown as RawDirectTradeRow | null) ?? null;
    error = fallback.error;
  }

  if (error) {
    if (isDirectTradeTableMissing(error.message, error.code)) {
      return { post: null, inquiries: [], schemaReady: false, error: null };
    }
    console.error(`[direct-trade] 상세 조회 실패 (${error.message})`);
    return {
      post: null,
      inquiries: [],
      schemaReady: true,
      error: "직거래 게시글을 불러오지 못했습니다.",
    };
  }

  if (!rowData) {
    return { post: null, inquiries: [], schemaReady: true, error: null };
  }

  const row = rowData;
  if (isExpiredSoldRow(row)) {
    triggerOpportunisticDirectTradePurge();
    return { post: null, inquiries: [], schemaReady: true, error: null };
  }

  const isSeller = Boolean(viewer.userId && viewer.userId === row.seller_id);
  const canContact = Boolean(viewer.userId && (viewer.approved || viewer.isAdmin));

  let sellerLabel = row.seller_label?.trim() || "회원";
  let sellerMemberType: MemberType | null = null;
  let sellerRegionSummary = shortSido(row.sido);
  let sellerPhone: string | null = null;

  if (admin) {
    const [sellerRes, regionRes] = await Promise.all([
      admin
        .from("profiles")
        .select("id, member_type, company_name, contact_name, phone")
        .eq("id", row.seller_id)
        .maybeSingle(),
      admin
        .from("profile_regions")
        .select("sido")
        .eq("profile_id", row.seller_id)
        .limit(30),
    ]);

    if (sellerRes.data) {
      const sp = sellerRes.data as {
        id: string;
        member_type: MemberType;
        company_name: string;
        contact_name: string;
        phone: string;
      };
      sellerLabel = displayLabel(sp.member_type, sp.company_name, sp.contact_name);
      sellerMemberType = sp.member_type;
      if (canContact && (row.status !== "sold" || isSeller || viewer.isAdmin)) {
        sellerPhone = sp.phone || null;
      }
    }

    if (Array.isArray(regionRes.data) && regionRes.data.length > 0) {
      const uniqueSidos = Array.from(
        new Set(
          (regionRes.data as Array<{ sido: string }>)
            .map((r) => shortSido(r.sido))
            .filter(Boolean),
        ),
      );
      if (uniqueSidos.length > 0) {
        sellerRegionSummary =
          uniqueSidos.length <= 3
            ? uniqueSidos.join(" · ")
            : `${uniqueSidos.slice(0, 3).join(" · ")} 외 ${uniqueSidos.length - 3}곳`;
      }
    }
  }

  const images = Array.isArray(row.image_urls)
    ? row.image_urls.filter(Boolean).slice(0, MAX_DIRECT_TRADE_IMAGES)
    : [];
  const status = isDirectTradeStatus(row.status) ? row.status : DIRECT_TRADE_STATUSES[0];

  const post: DirectTradeDetail = {
    id: row.id,
    sellerId: row.seller_id,
    sellerLabel,
    sellerMemberType,
    sellerRegionSummary,
    sellerPhone,
    title: row.title,
    category: isDirectTradeCategory(row.category)
      ? row.category
      : DIRECT_TRADE_CATEGORIES[4],
    itemCondition: isDirectTradeCondition(row.item_condition)
      ? row.item_condition
      : DIRECT_TRADE_CONDITIONS[1],
    isFree: Boolean(row.is_free) || row.price <= 0,
    price: Math.max(0, row.price ?? 0),
    sido: row.sido,
    sigungu: row.sigungu || "전체",
    tradeMethod: isDirectTradeMethod(row.trade_method)
      ? row.trade_method
      : DIRECT_TRADE_METHODS[0],
    description: row.description ?? "",
    imageUrls: images,
    status,
    completedAt: resolveSoldCompletedAt(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };

  let inquiries: DirectTradeInquiry[] = [];
  if (viewer.userId && (isSeller || viewer.isAdmin || viewer.approved)) {
    let query = readClient
      .from("direct_trade_inquiries")
      .select("id, post_id, buyer_id, buyer_label, message, offer_price, created_at")
      .eq("post_id", row.id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (!isSeller && !viewer.isAdmin) {
      query = query.eq("buyer_id", viewer.userId);
    }

    const { data: inquiryRows, error: inquiryError } = await query;
    if (!inquiryError && Array.isArray(inquiryRows) && inquiryRows.length > 0) {
      const typedRows = inquiryRows as RawInquiryRow[];
      const buyerMap = new Map<string, { label: string; phone: string | null }>();

      if (admin) {
        const buyerIds = Array.from(new Set(typedRows.map((r) => r.buyer_id).filter(Boolean)));
        if (buyerIds.length > 0) {
          const { data: buyerProfiles } = await admin
            .from("profiles")
            .select("id, member_type, company_name, contact_name, phone")
            .in("id", buyerIds);
          for (const bp of (buyerProfiles ?? []) as Array<{
            id: string;
            member_type: MemberType;
            company_name: string;
            contact_name: string;
            phone: string;
          }>) {
            buyerMap.set(bp.id, {
              label: displayLabel(bp.member_type, bp.company_name, bp.contact_name),
              phone: isSeller || viewer.isAdmin ? bp.phone || null : null,
            });
          }
        }
      }

      inquiries = typedRows.map((ir) => {
        const enriched = buyerMap.get(ir.buyer_id);
        return {
          id: ir.id,
          postId: ir.post_id,
          buyerId: ir.buyer_id,
          buyerLabel: enriched?.label || ir.buyer_label?.trim() || "회원",
          buyerPhone: enriched?.phone ?? null,
          message: ir.message,
          offerPrice: typeof ir.offer_price === "number" ? ir.offer_price : null,
          createdAt: ir.created_at,
        };
      });
    }
  }

  return { post, inquiries, schemaReady: true, error: null };
}
