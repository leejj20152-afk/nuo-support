import "server-only";

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import type { AdDurationMonths, AdPermission, AdSlide } from "@/lib/types";

export const AD_DURATION_OPTIONS: readonly AdDurationMonths[] = [1, 2, 3, 4, 5, 6];
export const MAX_HOME_AD_SLIDES = 4;
export const MAX_AD_DETAIL_IMAGES = 5;

const AD_SLIDE_COLUMNS =
  "id, owner_id, created_by, slot_order, badge, title, subtitle, banner_image_url, body, detail_image_urls, cta_label, cta_url, contact_name, contact_phone, active, duration_months, starts_at, expires_at, created_at, updated_at";

const AD_PERMISSION_COLUMNS =
  "profile_id, enabled, duration_months, starts_at, expires_at, granted_by, created_at, updated_at";

export function isAdsTableMissingError(message?: string, code?: string) {
  if (!message && !code) return false;
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    Boolean(message?.includes("does not exist")) ||
    Boolean(message?.includes("schema cache"))
  );
}

const PLACEHOLDER_EXPIRES = "2099-12-31T23:59:59.000Z";
const PLACEHOLDER_STARTS = "2025-01-01T00:00:00.000Z";

export const PLACEHOLDER_AD_SLIDES: AdSlide[] = [
  {
    id: "slot-1",
    owner_id: null,
    created_by: null,
    slot_order: 1,
    badge: "AD SLOT 01",
    title: "전국 POS·키오스크 제휴 파트너 홍보 슬롯",
    subtitle: "배너 클릭 시 전용 세부 랜딩페이지와 상세 이미지·문의처가 연결됩니다.",
    banner_image_url: null,
    body: "이 슬롯은 누오서포트 홈 상단 1번 슬라이드 배너 기본 안내 화면입니다.\n\n관리자 또는 광고 등록 권한(1~6개월)을 부여받은 회원이 배너 이미지(권장 1200×360px)와 상세 안내 이미지를 등록하면 실제 제휴 캠페인으로 즉시 전환됩니다.",
    detail_image_urls: [],
    cta_label: "광고 관리 바로가기",
    cta_url: null,
    contact_name: "누오서포트 운영팀",
    contact_phone: "",
    active: true,
    duration_months: 1,
    starts_at: PLACEHOLDER_STARTS,
    expires_at: PLACEHOLDER_EXPIRES,
    created_at: PLACEHOLDER_STARTS,
    updated_at: PLACEHOLDER_STARTS,
    is_placeholder: true,
  },
  {
    id: "slot-2",
    owner_id: null,
    created_by: null,
    slot_order: 2,
    badge: "AD SLOT 02",
    title: "장비·부자재 총판 및 유지보수 파트너십 안내",
    subtitle: "최대 4페이지 슬라이드 · 약 2초 자동 전환 및 터치 스와이프 지원",
    banner_image_url: null,
    body: "단말기·영수증프린터·네트워크 장비 프로모션, 지역 총판 모집 등 POS 업계 전용 제휴 소식을 상세 이미지와 함께 소개할 수 있는 공간입니다.",
    detail_image_urls: [],
    cta_label: "상세 안내 확인",
    cta_url: null,
    contact_name: "누오서포트 파트너십",
    contact_phone: "",
    active: true,
    duration_months: 1,
    starts_at: PLACEHOLDER_STARTS,
    expires_at: PLACEHOLDER_EXPIRES,
    created_at: PLACEHOLDER_STARTS,
    updated_at: PLACEHOLDER_STARTS,
    is_placeholder: true,
  },
  {
    id: "slot-3",
    owner_id: null,
    created_by: null,
    slot_order: 3,
    badge: "AD SLOT 03",
    title: "VAN · 결제 인프라 · 매장 솔루션 공동 프로모션",
    subtitle: "1개월~6개월 노출 기간 지정 · 만료 시 홈 화면 자동 숨김 처리",
    banner_image_url: null,
    body: "노출 기간(1~6개월)을 지정해 운영할 수 있으며, 지정된 만료 일시가 지나면 별도 수동 작업 없이 홈 화면 슬라이드에서 자동으로 숨김 처리됩니다.",
    detail_image_urls: [],
    cta_label: "상세 안내 확인",
    cta_url: null,
    contact_name: "누오서포트 운영팀",
    contact_phone: "",
    active: true,
    duration_months: 1,
    starts_at: PLACEHOLDER_STARTS,
    expires_at: PLACEHOLDER_EXPIRES,
    created_at: PLACEHOLDER_STARTS,
    updated_at: PLACEHOLDER_STARTS,
    is_placeholder: true,
  },
  {
    id: "slot-4",
    owner_id: null,
    created_by: null,
    slot_order: 4,
    badge: "AD SLOT 04",
    title: "현장 엔지니어 네트워크 전용 브랜드 배너",
    subtitle: "배너 자동 리사이즈(200KB 이하 지향) · 랜딩 상세 이미지 첨부 지원",
    banner_image_url: null,
    body: "와이드 배너 이미지와 본문 상세 이미지(가로 최대 1200px 자동 최적화), 담당자 연락처 및 외부 링크 CTA 버튼을 자유롭게 구성할 수 있습니다.",
    detail_image_urls: [],
    cta_label: "상세 안내 확인",
    cta_url: null,
    contact_name: "누오서포트 운영팀",
    contact_phone: "",
    active: true,
    duration_months: 1,
    starts_at: PLACEHOLDER_STARTS,
    expires_at: PLACEHOLDER_EXPIRES,
    created_at: PLACEHOLDER_STARTS,
    updated_at: PLACEHOLDER_STARTS,
    is_placeholder: true,
  },
];

function normalizeSlideRow(raw: Partial<AdSlide> & { id: string; title: string; expires_at: string }): AdSlide {
  const months = Number(raw.duration_months ?? 1);
  const safeMonths = (months >= 1 && months <= 6 ? months : 1) as AdDurationMonths;
  return {
    id: raw.id,
    owner_id: raw.owner_id ?? null,
    created_by: raw.created_by ?? null,
    slot_order: Math.min(4, Math.max(1, Number(raw.slot_order ?? 1))),
    badge: raw.badge?.trim() || "PARTNER AD",
    title: raw.title,
    subtitle: raw.subtitle ?? "",
    banner_image_url: raw.banner_image_url ?? null,
    body: raw.body ?? "",
    detail_image_urls: Array.isArray(raw.detail_image_urls) ? raw.detail_image_urls.filter(Boolean).slice(0, MAX_AD_DETAIL_IMAGES) : [],
    cta_label: raw.cta_label?.trim() || "상담·문의하기",
    cta_url: raw.cta_url ?? null,
    contact_name: raw.contact_name ?? "",
    contact_phone: raw.contact_phone ?? "",
    active: Boolean(raw.active),
    duration_months: safeMonths,
    starts_at: raw.starts_at ?? new Date().toISOString(),
    expires_at: raw.expires_at,
    created_at: raw.created_at ?? new Date().toISOString(),
    updated_at: raw.updated_at ?? new Date().toISOString(),
  };
}

export function isAdPermissionCurrentlyActive(permission: AdPermission | null | undefined, nowMs = Date.now()) {
  if (!permission || !permission.enabled) return false;
  const startsMs = Date.parse(permission.starts_at);
  const expiresMs = Date.parse(permission.expires_at);
  if (Number.isNaN(startsMs) || Number.isNaN(expiresMs)) return false;
  return startsMs <= nowMs && expiresMs > nowMs;
}

export function isAdSlideCurrentlyLive(slide: AdSlide, nowMs = Date.now()) {
  if (!slide.active) return false;
  const startsMs = Date.parse(slide.starts_at);
  const expiresMs = Date.parse(slide.expires_at);
  if (Number.isNaN(startsMs) || Number.isNaN(expiresMs)) return false;
  return startsMs <= nowMs && expiresMs > nowMs;
}

const fetchHomeSlidesSnapshot = unstable_cache(
  async (): Promise<{
    schemaMissing: boolean;
    hasRegisteredRows: boolean;
    slides: AdSlide[];
  }> => {
    const admin = createAdminClient();
    const publicClient = createPublicClient();
    const client = publicClient ?? admin;
    if (!client) {
      return { schemaMissing: false, hasRegisteredRows: false, slides: [] };
    }

    const nowIso = new Date().toISOString();
    const [activeRes, anyCountRes] = await Promise.all([
      client
        .from("ad_slides")
        .select(AD_SLIDE_COLUMNS)
        .eq("active", true)
        .lte("starts_at", nowIso)
        .gt("expires_at", nowIso)
        .order("slot_order", { ascending: true })
        .order("updated_at", { ascending: false })
        .limit(MAX_HOME_AD_SLIDES),
      (admin ?? client).from("ad_slides").select("id", { count: "exact", head: true }),
    ]);

    if (activeRes.error) {
      if (isAdsTableMissingError(activeRes.error.message, activeRes.error.code)) {
        return { schemaMissing: true, hasRegisteredRows: false, slides: [] };
      }
      return { schemaMissing: false, hasRegisteredRows: false, slides: [] };
    }

    const rawRows = (activeRes.data ?? []) as Array<Partial<AdSlide> & { id: string; title: string; expires_at: string }>;
    let normalized = rawRows.map(normalizeSlideRow);

    // admin 클라이언트로 읽은 경우에도 비관리자 소유자의 권한 만료 여부를 한 번 더 검증합니다.
    if (admin && normalized.some((item) => item.owner_id)) {
      const ownerIds = Array.from(new Set(normalized.map((item) => item.owner_id).filter(Boolean))) as string[];
      const [{ data: ownerProfiles }, { data: ownerPerms }] = await Promise.all([
        admin.from("profiles").select("id, is_admin").in("id", ownerIds),
        admin.from("ad_permissions").select(AD_PERMISSION_COLUMNS).in("profile_id", ownerIds),
      ]);
      const adminSet = new Set(
        (ownerProfiles ?? [])
          .filter((row: { id: string; is_admin: boolean }) => row.is_admin)
          .map((row: { id: string }) => row.id),
      );
      const permMap = new Map<string, AdPermission>();
      for (const perm of (ownerPerms ?? []) as AdPermission[]) {
        permMap.set(perm.profile_id, perm);
      }
      const nowMs = Date.now();
      normalized = normalized.filter((slide) => {
        if (!slide.owner_id || adminSet.has(slide.owner_id)) return true;
        return isAdPermissionCurrentlyActive(permMap.get(slide.owner_id), nowMs);
      });
    }

    return {
      schemaMissing: false,
      hasRegisteredRows: (anyCountRes.count ?? rawRows.length) > 0,
      slides: normalized,
    };
  },
  ["active-ad-slides"],
  { tags: ["ads"], revalidate: 60 },
);

export async function getHomeAdSlides(): Promise<{
  slides: AdSlide[];
  usingPlaceholders: boolean;
  schemaMissing: boolean;
}> {
  const snapshot = await fetchHomeSlidesSnapshot();
  const nowMs = Date.now();
  const liveSlides = snapshot.slides
    .filter((slide) => isAdSlideCurrentlyLive(slide, nowMs))
    .slice(0, MAX_HOME_AD_SLIDES);

  if (liveSlides.length > 0) {
    return {
      slides: liveSlides,
      usingPlaceholders: false,
      schemaMissing: snapshot.schemaMissing,
    };
  }

  // 아직 등록된 광고가 한 건도 없거나 마이그레이션 전이면 기본 슬롯 프리뷰(1~4)를 표시하고,
  // 등록된 광고가 있었는데 기간이 모두 만료된 경우에는 만료된 광고를 자동으로 숨깁니다.
  if (!snapshot.hasRegisteredRows) {
    return {
      slides: PLACEHOLDER_AD_SLIDES,
      usingPlaceholders: true,
      schemaMissing: snapshot.schemaMissing,
    };
  }

  return {
    slides: [],
    usingPlaceholders: false,
    schemaMissing: snapshot.schemaMissing,
  };
}

export async function getAdSlideDetail(
  id: string,
  viewer?: { userId: string | null; isAdmin: boolean },
): Promise<{
  slide: AdSlide | null;
  canEdit: boolean;
  isExpired: boolean;
  schemaMissing: boolean;
}> {
  const placeholder = PLACEHOLDER_AD_SLIDES.find((item) => item.id === id);
  if (placeholder) {
    return {
      slide: placeholder,
      canEdit: Boolean(viewer?.isAdmin),
      isExpired: false,
      schemaMissing: false,
    };
  }

  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return { slide: null, canEdit: false, isExpired: false, schemaMissing: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ad_slides")
    .select(AD_SLIDE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return {
      slide: null,
      canEdit: false,
      isExpired: false,
      schemaMissing: isAdsTableMissingError(error.message, error.code),
    };
  }
  if (!data) {
    return { slide: null, canEdit: false, isExpired: false, schemaMissing: false };
  }

  const slide = normalizeSlideRow(data as Partial<AdSlide> & { id: string; title: string; expires_at: string });
  const nowMs = Date.now();
  const isOwner = Boolean(viewer?.userId && slide.owner_id === viewer.userId);
  const canPrivilegeView = Boolean(viewer?.isAdmin || isOwner);
  const isLive = isAdSlideCurrentlyLive(slide, nowMs);

  if (!isLive && !canPrivilegeView) {
    return { slide: null, canEdit: false, isExpired: true, schemaMissing: false };
  }

  let canEdit = Boolean(viewer?.isAdmin);
  if (!canEdit && isOwner && viewer?.userId) {
    const perm = await getMyAdPermission(viewer.userId);
    canEdit = isAdPermissionCurrentlyActive(perm.permission, nowMs);
  }

  return {
    slide,
    canEdit,
    isExpired: !isLive,
    schemaMissing: false,
  };
}

export async function getMyAdPermission(userId: string): Promise<{
  permission: AdPermission | null;
  active: boolean;
  schemaMissing: boolean;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ad_permissions")
    .select(AD_PERMISSION_COLUMNS)
    .eq("profile_id", userId)
    .maybeSingle();

  if (error) {
    return {
      permission: null,
      active: false,
      schemaMissing: isAdsTableMissingError(error.message, error.code),
    };
  }

  const permission = (data as AdPermission | null) ?? null;
  return {
    permission,
    active: isAdPermissionCurrentlyActive(permission),
    schemaMissing: false,
  };
}

export async function listAllAdPermissionsForAdmin(): Promise<{
  permissions: Record<string, AdPermission>;
  schemaMissing: boolean;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("ad_permissions").select(AD_PERMISSION_COLUMNS);
  if (error) {
    return {
      permissions: {},
      schemaMissing: isAdsTableMissingError(error.message, error.code),
    };
  }

  const map: Record<string, AdPermission> = {};
  for (const row of (data ?? []) as AdPermission[]) {
    map[row.profile_id] = row;
  }
  return { permissions: map, schemaMissing: false };
}

export async function listManageableAdSlides(options: {
  userId: string;
  isAdmin: boolean;
}): Promise<{
  slides: AdSlide[];
  activeHomeCount: number;
  fetchedAtMs: number;
  schemaMissing: boolean;
  error: string | null;
}> {
  const fetchedAtMs = Date.now();
  const supabase = await createClient();
  let query = supabase
    .from("ad_slides")
    .select(AD_SLIDE_COLUMNS)
    .order("slot_order", { ascending: true })
    .order("updated_at", { ascending: false });

  if (!options.isAdmin) {
    query = query.eq("owner_id", options.userId);
  }

  const nowIso = new Date(fetchedAtMs).toISOString();
  const [{ data, error }, activeCountRes] = await Promise.all([
    query,
    supabase
      .from("ad_slides")
      .select("id", { count: "exact", head: true })
      .eq("active", true)
      .lte("starts_at", nowIso)
      .gt("expires_at", nowIso),
  ]);

  if (error) {
    if (isAdsTableMissingError(error.message, error.code)) {
      return { slides: [], activeHomeCount: 0, fetchedAtMs, schemaMissing: true, error: null };
    }
    return { slides: [], activeHomeCount: 0, fetchedAtMs, schemaMissing: false, error: error.message };
  }

  const slides = (
    (data ?? []) as Array<Partial<AdSlide> & { id: string; title: string; expires_at: string }>
  ).map(normalizeSlideRow);

  return {
    slides,
    activeHomeCount: Math.min(MAX_HOME_AD_SLIDES, activeCountRes.count ?? 0),
    fetchedAtMs,
    schemaMissing: false,
    error: null,
  };
}
