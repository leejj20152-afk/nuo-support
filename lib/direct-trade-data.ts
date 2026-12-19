import "server-only";

import { after } from "next/server";
import {
  DIRECT_TRADE_BUCKET,
  DIRECT_TRADE_CONDITIONS,
  DIRECT_TRADE_METHODS,
  DIRECT_TRADE_AUTO_RATING_SCORE,
  DIRECT_TRADE_SOLD_RETENTION_DAYS,
  extractDirectTradeStoragePath,
  isDirectTradeCondition,
  isDirectTradeMethod,
  MAX_DIRECT_TRADE_IMAGES,
  normalizeDirectTradeCategory,
  normalizeDirectTradeStatus,
  normalizeDirectTradeTradeMethods,
  type DirectTradeDetail,
  type DirectTradeSummary,
} from "@/lib/direct-trade";
import { checkCompletionReminderWindowKst } from "@/lib/completion-reminder-schedule";
import { getDirectTradeRatingForPost, getDirectTradeRatingStatsBySellerIds } from "@/lib/direct-trade-ratings-data";
import { displayLabel, shortSido } from "@/lib/format";
import { isDirectTradeSellerVisible } from "@/lib/member-access";
import { sendPushToProfile } from "@/lib/push";
import { buildWorkerRatingStats } from "@/lib/rating-utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { MemberType } from "@/lib/types";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const RETENTION_MS = DIRECT_TRADE_SOLD_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const OPPORTUNISTIC_PURGE_INTERVAL_MS = 30 * 60 * 1000;
let lastOpportunisticPurgeAtMs = 0;

const SUMMARY_COLUMNS_WITH_COMPLETED =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, trade_methods, image_urls, status, completed_at, created_at, updated_at";
const SUMMARY_COLUMNS_LEGACY =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, image_urls, status, created_at, updated_at";

const DETAIL_COLUMNS_WITH_COMPLETED =
  "id, seller_id, seller_label, title, category, item_condition, is_free, price, sido, sigungu, trade_method, trade_methods, description, image_urls, status, completed_at, buyer_id, created_at, updated_at";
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
  trade_methods?: string[] | null;
  description?: string;
  image_urls: string[] | null;
  status: string;
  completed_at?: string | null;
  buyer_id?: string | null;
  created_at: string;
  updated_at?: string;
};

export function isDirectTradeTableMissing(message: string, code?: string) {
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("direct_trade_posts")
  );
}

export function isMissingCompletedAtColumn(message: string, code?: string) {
  return (
    (code === "42703" || code === "PGRST204" || message.includes("completed_at")) &&
    message.includes("completed_at")
  );
}

export function isMissingTradeMethodsColumn(message: string, code?: string) {
  return (
    (code === "42703" || code === "PGRST204" || message.includes("trade_methods")) &&
    message.includes("trade_methods")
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
 * 거래완료 후 7일이 경과한 직거래 게시글을 완료 시각 오래된 순으로 처리합니다.
 * - 구매자가 지정된 미평가 건은 8점 자동 부여 후 게시글·사진을 영구 삭제합니다.
 * - 평점은 post_id SET NULL로 영구 보존합니다.
 */
export async function purgeExpiredDirectTradePosts(options?: {
  batchLimit?: number;
}): Promise<{
  ok: boolean;
  purgedPosts: number;
  removedImages: number;
  autoRated: number;
}> {
  const admin = createAdminClient();
  if (!admin) {
    return { ok: false, purgedPosts: 0, removedImages: 0, autoRated: 0 };
  }

  const batchLimit = Math.min(Math.max(options?.batchLimit ?? 50, 1), 200);
  const cutoffIso = new Date(Date.now() - RETENTION_MS).toISOString();
  const nightSkip = !checkCompletionReminderWindowKst().allowed;

  type PurgeCandidate = {
    id: string;
    seller_id: string;
    buyer_id?: string | null;
    title: string;
    image_urls: string[] | null;
    completed_at?: string | null;
    updated_at?: string | null;
  };

  let candidates: PurgeCandidate[] = [];

  const withCompleted = await admin
    .from("direct_trade_posts")
    .select("id, seller_id, buyer_id, title, image_urls, completed_at, updated_at")
    .eq("status", "sold")
    .or(`completed_at.lte.${cutoffIso},and(completed_at.is.null,updated_at.lte.${cutoffIso})`)
    .order("completed_at", { ascending: true, nullsFirst: true })
    .order("updated_at", { ascending: true })
    .limit(batchLimit);

  if (withCompleted.error) {
    if (isDirectTradeTableMissing(withCompleted.error.message, withCompleted.error.code)) {
      return { ok: true, purgedPosts: 0, removedImages: 0, autoRated: 0 };
    }
    if (isMissingCompletedAtColumn(withCompleted.error.message, withCompleted.error.code)) {
      const legacy = await admin
        .from("direct_trade_posts")
        .select("id, seller_id, title, image_urls, updated_at")
        .eq("status", "sold")
        .lte("updated_at", cutoffIso)
        .order("updated_at", { ascending: true })
        .limit(batchLimit);

      if (legacy.error) {
        console.error(`[direct-trade] 만료 게시글 조회 실패 (${legacy.error.message})`);
        return { ok: false, purgedPosts: 0, removedImages: 0, autoRated: 0 };
      }
      candidates = (legacy.data ?? []) as PurgeCandidate[];
    } else {
      console.error(`[direct-trade] 만료 게시글 조회 실패 (${withCompleted.error.message})`);
      return { ok: false, purgedPosts: 0, removedImages: 0, autoRated: 0 };
    }
  } else {
    candidates = (withCompleted.data ?? []) as PurgeCandidate[];
  }

  if (candidates.length === 0) {
    return { ok: true, purgedPosts: 0, removedImages: 0, autoRated: 0 };
  }

  let purgedPosts = 0;
  let removedImages = 0;
  let autoRated = 0;

  for (const item of candidates) {
    const buyerId = item.buyer_id ?? null;
    let insertedAutoRating = false;

    if (buyerId && buyerId !== item.seller_id) {
      const sellerVisibility = await admin
        .from("profiles")
        .select("status, is_admin, withdrawn_at, suspended_at")
        .eq("id", item.seller_id)
        .maybeSingle();
      const sellerVisible = sellerVisibility.data
        ? isDirectTradeSellerVisible(
            sellerVisibility.data as {
              status?: string | null;
              is_admin?: boolean | null;
              withdrawn_at?: string | null;
              suspended_at?: string | null;
            },
          )
        : false;

      if (sellerVisible) {
        const existingRating = await admin
          .from("direct_trade_ratings")
          .select("id")
          .eq("post_id", item.id)
          .maybeSingle();

        if (existingRating.error && existingRating.error.code !== "PGRST116") {
          if (
            existingRating.error.code !== "42P01" &&
            existingRating.error.code !== "PGRST205" &&
            !existingRating.error.message.includes("direct_trade_ratings")
          ) {
            console.error(
              `[direct-trade] 자동 평점 사전 조회 실패 (${existingRating.error.message}) post=${item.id}`,
            );
            continue;
          }
        } else if (!existingRating.data) {
          const insertRating = await admin.from("direct_trade_ratings").insert({
            post_id: item.id,
            seller_id: item.seller_id,
            buyer_id: buyerId,
            score: DIRECT_TRADE_AUTO_RATING_SCORE,
            comment: null,
            is_auto_rated: true,
            post_title_snapshot: item.title,
          });

          if (insertRating.error) {
            if (insertRating.error.code === "23505") {
              // 이미 평점이 있으면 삭제 단계로 진행
            } else {
              console.error(
                `[direct-trade] 자동 평점 저장 실패로 게시글 삭제를 건너뜁니다 (${insertRating.error.message}) post=${item.id}`,
              );
              continue;
            }
          } else {
            insertedAutoRating = true;
            autoRated += 1;
          }
        }
      }
    }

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
      if (insertedAutoRating && !nightSkip) {
        try {
          await sendPushToProfile(item.seller_id, {
            title: "직거래 자동 평점 안내",
            body: `'${item.title}' 직거래 완료 후 7일이 경과해 자동 평점 8점이 반영되었습니다.`,
            url: "/market-direct",
            tag: `direct-trade-auto-rating-${item.id}`,
          });
        } catch (err) {
          console.error("[direct-trade] 자동 평점 푸시 실패:", err);
        }
      }
    } else {
      console.error(`[direct-trade] 만료 게시글 영구 삭제 실패 (${deleteErr.message})`);
    }
  }

  return { ok: true, purgedPosts, removedImages, autoRated };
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
  viewerUserId?: string | null;
  viewerIsAdmin?: boolean;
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

  if (
    error &&
    (isMissingCompletedAtColumn(error.message, error.code) ||
      isMissingTradeMethodsColumn(error.message, error.code))
  ) {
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
  const hiddenSellerIds = new Set<string>();
  const viewerIsAdmin = Boolean(options?.viewerIsAdmin);
  if (admin) {
    const sellerIds = Array.from(new Set(rows.map((r) => r.seller_id).filter(Boolean)));
    if (sellerIds.length > 0) {
      const primaryProfiles = await admin
        .from("profiles")
        .select("id, member_type, company_name, contact_name, status, is_admin, withdrawn_at, suspended_at")
        .in("id", sellerIds);
      let profiles = (primaryProfiles.data ?? []) as Array<{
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
        primaryProfiles.error &&
        (primaryProfiles.error.code === "42703" ||
          primaryProfiles.error.code === "PGRST204" ||
          primaryProfiles.error.message.includes("suspended_at"))
      ) {
        const fallback = await admin
          .from("profiles")
          .select("id, member_type, company_name, contact_name, status, is_admin, withdrawn_at")
          .in("id", sellerIds);
        profiles = (fallback.data ?? []) as typeof profiles;
      }
      for (const p of profiles) {
        sellerMap.set(p.id, displayLabel(p.member_type, p.company_name, p.contact_name));
        if (!viewerIsAdmin && !isDirectTradeSellerVisible(p)) {
          hiddenSellerIds.add(p.id);
        }
      }
    }
  }

  const visibleRows = viewerIsAdmin
    ? rows
    : rows.filter((row) => !hiddenSellerIds.has(row.seller_id));
  if (visibleRows.length === 0) {
    return { posts: [], schemaReady: true, error: null };
  }

  const posts: DirectTradeSummary[] = visibleRows.map((row) => {
    const images = Array.isArray(row.image_urls)
      ? row.image_urls.filter(Boolean).slice(0, MAX_DIRECT_TRADE_IMAGES)
      : [];
    return {
      id: row.id,
      sellerId: row.seller_id,
      sellerLabel: sellerMap.get(row.seller_id) || row.seller_label?.trim() || "회원",
      title: row.title,
      category: normalizeDirectTradeCategory(row.category),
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
      tradeMethods: normalizeDirectTradeTradeMethods(row.trade_methods, row.trade_method),
      thumbnailUrl: images[0] ?? null,
      imageCount: images.length,
      status: normalizeDirectTradeStatus(row.status),
      completedAt: resolveSoldCompletedAt(row),
      createdAt: row.created_at,
      interestCount: 0,
      sellerDirectTradeRatingAverage: 0,
      sellerDirectTradeRatingCount: 0,
    };
  });

  const ratingStats = await getDirectTradeRatingStatsBySellerIds(
    posts.map((post) => post.sellerId),
  );
  for (const post of posts) {
    const stats = ratingStats.get(post.sellerId);
    if (!stats || stats.count < 1) continue;
    post.sellerDirectTradeRatingAverage = stats.average;
    post.sellerDirectTradeRatingCount = stats.count;
  }

  const viewerUserId = options?.viewerUserId ?? null;
  if (viewerUserId) {
    const ownPostIds = posts
      .filter((post) => post.sellerId === viewerUserId)
      .map((post) => post.id);
    if (ownPostIds.length > 0) {
      const { countDirectTradeInterestsForSellerPosts } = await import(
        "@/lib/direct-trade-interests-data"
      );
      const counts = await countDirectTradeInterestsForSellerPosts(viewerUserId, ownPostIds);
      for (const post of posts) {
        if (post.sellerId === viewerUserId) {
          post.interestCount = counts.get(post.id) ?? 0;
        }
      }
    }
  }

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
  schemaReady: boolean;
  error: string | null;
}> {
  if (!UUID_RE.test(id)) {
    return { post: null, schemaReady: true, error: null };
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

  if (
    error &&
    (isMissingCompletedAtColumn(error.message, error.code) ||
      isMissingTradeMethodsColumn(error.message, error.code) ||
      error.message.includes("buyer_id"))
  ) {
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
      return { post: null, schemaReady: false, error: null };
    }
    console.error(`[direct-trade] 상세 조회 실패 (${error.message})`);
    return {
      post: null,
      schemaReady: true,
      error: "직거래 게시글을 불러오지 못했습니다.",
    };
  }

  if (!rowData) {
    return { post: null, schemaReady: true, error: null };
  }

  const row = rowData;
  if (isExpiredSoldRow(row)) {
    triggerOpportunisticDirectTradePurge();
    return { post: null, schemaReady: true, error: null };
  }

  if (!viewer.isAdmin && admin) {
    const sellerVisibility = await admin
      .from("profiles")
      .select("status, is_admin, withdrawn_at, suspended_at")
      .eq("id", row.seller_id)
      .maybeSingle();
    if (
      sellerVisibility.error &&
      (sellerVisibility.error.code === "42703" ||
        sellerVisibility.error.code === "PGRST204" ||
        sellerVisibility.error.message.includes("suspended_at"))
    ) {
      const fallbackVisibility = await admin
        .from("profiles")
        .select("status, is_admin, withdrawn_at")
        .eq("id", row.seller_id)
        .maybeSingle();
      if (
        fallbackVisibility.data &&
        !isDirectTradeSellerVisible(
          fallbackVisibility.data as {
            status?: string | null;
            is_admin?: boolean | null;
            withdrawn_at?: string | null;
          },
        )
      ) {
        return { post: null, schemaReady: true, error: null };
      }
    } else if (
      sellerVisibility.data &&
      !isDirectTradeSellerVisible(
        sellerVisibility.data as {
          status?: string | null;
          is_admin?: boolean | null;
          withdrawn_at?: string | null;
          suspended_at?: string | null;
        },
      )
    ) {
      return { post: null, schemaReady: true, error: null };
    }
  }

  const isSeller = Boolean(viewer.userId && viewer.userId === row.seller_id);
  const canContact = Boolean(viewer.userId && (viewer.approved || viewer.isAdmin));

  let sellerLabel = row.seller_label?.trim() || "회원";
  let sellerMemberType: MemberType | null = null;
  let sellerRegionSummary = shortSido(row.sido);
  let sellerPhone: string | null = null;
  let sellerHasLogo = false;
  let sellerJoinedAt: string | null = null;
  let sellerRatingTotal = 0;
  let sellerRatingCount = 0;
  let sellerRatingAverage = 0;
  let sellerCompletedCount = 0;
  const canViewSellerTrust = Boolean(viewer.userId && (viewer.approved || viewer.isAdmin));

  if (admin) {
    const [sellerRes, regionRes] = await Promise.all([
      admin
        .from("profiles")
        .select(
          "id, member_type, company_name, contact_name, phone, created_at, id_photo_path, id_photo_kind",
        )
        .eq("id", row.seller_id)
        .maybeSingle(),
      admin
        .from("profile_regions")
        .select("sido")
        .eq("profile_id", row.seller_id)
        .limit(30),
    ]);

    let sellerRow = sellerRes.data as {
      id: string;
      member_type: MemberType;
      company_name: string;
      contact_name: string;
      phone: string;
      created_at?: string | null;
      id_photo_path?: string | null;
      id_photo_kind?: string | null;
    } | null;

    if (
      sellerRes.error &&
      (sellerRes.error.code === "42703" ||
        sellerRes.error.code === "PGRST204" ||
        sellerRes.error.message.includes("id_photo"))
    ) {
      const fallbackSeller = await admin
        .from("profiles")
        .select("id, member_type, company_name, contact_name, phone, created_at")
        .eq("id", row.seller_id)
        .maybeSingle();
      sellerRow = fallbackSeller.data as typeof sellerRow;
    }

    if (sellerRow) {
      sellerLabel = displayLabel(sellerRow.member_type, sellerRow.company_name, sellerRow.contact_name);
      sellerMemberType = sellerRow.member_type;
      if (canContact && (row.status !== "sold" || isSeller || viewer.isAdmin)) {
        sellerPhone = sellerRow.phone || null;
      }
      if (canViewSellerTrust) {
        sellerJoinedAt = sellerRow.created_at ?? null;
        const photoPath =
          typeof sellerRow.id_photo_path === "string" ? sellerRow.id_photo_path.trim() : "";
        sellerHasLogo =
          Boolean(photoPath) &&
          sellerRow.member_type !== "freelancer" &&
          (sellerRow.id_photo_kind === "company_logo" || photoPath.includes("/company-logo-"));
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

    if (canViewSellerTrust) {
      const [ratingsRes, completedRes] = await Promise.all([
        admin.from("job_ratings").select("job_id, score").eq("worker_id", row.seller_id),
        admin
          .from("jobs")
          .select("id", { count: "exact", head: true })
          .eq("matched_profile_id", row.seller_id)
          .not("completed_at", "is", null)
          .neq("status", "cancelled"),
      ]);

      const seenJobs = new Set<string>();
      let totalScore = 0;
      let ratingCount = 0;
      for (const rating of (ratingsRes.data ?? []) as Array<{ job_id: string; score: number }>) {
        if (!rating.job_id || seenJobs.has(rating.job_id)) continue;
        const score = Number(rating.score);
        if (!Number.isFinite(score) || score < 1 || score > 10) continue;
        seenJobs.add(rating.job_id);
        totalScore += score;
        ratingCount += 1;
      }
      const stats = buildWorkerRatingStats({
        totalScore,
        ratingCount,
        completedCount: completedRes.count ?? 0,
      });
      sellerRatingTotal = stats.totalScore;
      sellerRatingCount = stats.ratingCount;
      sellerRatingAverage = stats.averageScore10;
      sellerCompletedCount = stats.completedCount;
    }
  }

  const images = Array.isArray(row.image_urls)
    ? row.image_urls.filter(Boolean).slice(0, MAX_DIRECT_TRADE_IMAGES)
    : [];
  const status = normalizeDirectTradeStatus(row.status);
  const tradeRatingStats = canViewSellerTrust
    ? (await getDirectTradeRatingStatsBySellerIds([row.seller_id])).get(row.seller_id)
    : undefined;
  const postRating = status === "sold" ? await getDirectTradeRatingForPost(row.id) : null;

  const post: DirectTradeDetail = {
    id: row.id,
    sellerId: row.seller_id,
    sellerLabel,
    sellerMemberType,
    sellerRegionSummary,
    sellerPhone,
    sellerHasLogo,
    sellerJoinedAt,
    sellerRatingTotal,
    sellerRatingCount,
    sellerRatingAverage,
    sellerCompletedCount,
    title: row.title,
    category: normalizeDirectTradeCategory(row.category),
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
    tradeMethods: normalizeDirectTradeTradeMethods(row.trade_methods, row.trade_method),
    description: row.description ?? "",
    imageUrls: images,
    status,
    completedAt: resolveSoldCompletedAt(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    buyerId: row.buyer_id ?? null,
    ratingScore: postRating?.score ?? null,
    ratingComment: postRating?.comment ?? null,
    ratingCreatedAt: postRating?.createdAt ?? null,
    ratingIsAuto: Boolean(postRating?.isAutoRated),
    sellerDirectTradeRatingAverage: tradeRatingStats?.average ?? 0,
    sellerDirectTradeRatingCount: tradeRatingStats?.count ?? 0,
  };

  return { post, schemaReady: true, error: null };
}

export async function getDirectTradeReportPrefill(postId: string): Promise<{
  title: string;
  body: string;
} | null> {
  if (!UUID_RE.test(postId)) return null;

  const admin = createAdminClient();
  const client = admin ?? (await createClient());
  const { data, error } = await client
    .from("direct_trade_posts")
    .select("id, title, seller_id, seller_label")
    .eq("id", postId)
    .maybeSingle();

  if (error || !data) return null;

  const row = data as {
    id: string;
    title: string;
    seller_id: string;
    seller_label: string | null;
  };

  let sellerLabel = row.seller_label?.trim() || "회원";
  if (admin) {
    const { data: seller } = await admin
      .from("profiles")
      .select("member_type, company_name, contact_name")
      .eq("id", row.seller_id)
      .maybeSingle();
    if (seller) {
      const sp = seller as {
        member_type: MemberType;
        company_name: string;
        contact_name: string;
      };
      sellerLabel = displayLabel(sp.member_type, sp.company_name, sp.contact_name);
    }
  }

  const postUrl = `https://nuo.positkorea.co.kr/market-direct/${row.id}`;
  const title = `[직거래 신고] ${row.title}`.slice(0, 100);
  const body = [
    `게시글 제목: ${row.title}`,
    `판매자 업체명: ${sellerLabel}`,
    `게시글 URL: ${postUrl}`,
    "",
    "신고 사유를 아래에 적어 주세요.",
    "- ",
  ].join("\n");

  return { title, body };
}
