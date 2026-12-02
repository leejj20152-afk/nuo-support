import "server-only";

import { unstable_cache } from "next/cache";
import { isAdMarketCategory, isAdPlacement, maxSlotForPlacement } from "@/lib/ads-constants";
import { nowKstIso, toKstIsoString } from "@/lib/kst";
import { hideSlidesOutsidePartnerWindow, partnerSlideIsHidden } from "@/lib/partner-ads";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, createPublicClient } from "@/lib/supabase/server";
import type { AdDurationMonths, AdMarketCategory, AdPermission, AdPlacement, AdSlide } from "@/lib/types";

export const AD_DURATION_OPTIONS: readonly AdDurationMonths[] = [1, 2, 3, 4, 5, 6];
export const MAX_HOME_AD_SLIDES = 4;
export const MAX_AD_DETAIL_IMAGES = 5;

const AD_SLIDE_COLUMNS =
  "id, owner_id, created_by, placement, slot_order, category, badge, title, subtitle, banner_image_url, body, detail_image_urls, cta_label, cta_url, contact_name, contact_phone, active, duration_months, starts_at, expires_at, created_at, updated_at";

const AD_SLIDE_COLUMNS_NO_PLACEMENT =
  "id, owner_id, created_by, slot_order, category, badge, title, subtitle, banner_image_url, body, detail_image_urls, cta_label, cta_url, contact_name, contact_phone, active, duration_months, starts_at, expires_at, created_at, updated_at";

const LEGACY_AD_SLIDE_COLUMNS =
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

export function isCategoryColumnMissingError(message?: string, code?: string) {
  if (!message && !code) return false;
  return (
    code === "42703" ||
    code === "PGRST204" ||
    Boolean(message?.includes("category"))
  );
}

export function isPlacementColumnMissingError(message?: string, code?: string) {
  if (!message && !code) return false;
  return (
    (code === "42703" || code === "PGRST204") &&
    Boolean(message?.includes("placement"))
  );
}

const PLACEHOLDER_EXPIRES = "2099-12-31T23:59:59.000Z";
const PLACEHOLDER_STARTS = "2025-01-01T00:00:00.000Z";

export const PLACEHOLDER_AD_SLIDES: AdSlide[] = [
  {
    id: "slot-1",
    owner_id: null,
    created_by: null,
    placement: "home",
    slot_order: 1,
    category: "POS 및 주변기기",
    badge: "POS 및 주변기기",
    title: "전국 POS·키오스크·단말기 제휴 총판 안내",
    subtitle: "배너를 누르면 상세 안내 이미지와 문의처가 포함된 전용 페이지로 연결됩니다.",
    banner_image_url: null,
    body: "누오서포트 홈 및 마켓 제휴 홍보 배너 영역입니다.\n\n관리자 또는 광고 등록 권한(1~6개월)을 부여받은 회원이 와이드 배너 이미지(권장 1200×360px)와 상세 이미지를 등록하면 선택한 카테고리에 즉시 노출됩니다.",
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
    placement: "home",
    slot_order: 2,
    category: "소모품",
    badge: "소모품",
    title: "영수증 감열지·라벨지·매장 소모품 도매 공급 안내",
    subtitle: "고품질 감열지 및 주변 소모품 파트너 특가 공급 소식을 확인하세요.",
    banner_image_url: null,
    body: "영수증 감열지, 라벨지, 서명패드 케이블, 리더기 브라켓 등 매장 운영 필수 소모품 공급사 홍보 배너 공간입니다.",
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
    placement: "home",
    slot_order: 3,
    category: "대행.서비스",
    badge: "대행.서비스",
    title: "가맹점 개통 대행 및 전국 유지보수 협력 서비스",
    subtitle: "1개월~6개월 노출 기간 설정 · 만료 시 자동 비노출 처리",
    banner_image_url: null,
    body: "VAN/PG 개통 대행, 메뉴 등록 대행, 원격 기술지원 및 전국 현장 유지보수 서비스 제휴 안내를 등록할 수 있습니다.",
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
    placement: "home",
    slot_order: 4,
    category: "업무제휴",
    badge: "업무제휴",
    title: "전국 현장 엔지니어 및 지역 대리점 업무제휴 모집",
    subtitle: "상단 배너 및 세부 랜딩페이지 상세 이미지 첨부 지원",
    banner_image_url: null,
    body: "지역별 설치·A/S 협력사 모집, 인터넷·CCTV·테이블오더 결합 업무제휴 등 다양한 파트너십 소식을 안내할 수 있습니다.",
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

function inferCategoryFromRow(raw: {
  category?: unknown;
  badge?: string | null;
  title?: string | null;
}): AdMarketCategory {
  if (isAdMarketCategory(raw.category)) {
    return raw.category;
  }
  const trimmedBadge = raw.badge?.trim() ?? "";
  if (isAdMarketCategory(trimmedBadge)) {
    return trimmedBadge;
  }
  const combined = `${trimmedBadge} ${raw.title ?? ""}`.toLowerCase();
  if (/pos|포스|키오스크|단말기|프린터|주변기기|리더기/.test(combined)) return "POS 및 주변기기";
  if (/소모품|감열지|용지|라벨|케이블|부자재/.test(combined)) return "소모품";
  if (/대행|서비스|개통|렌탈|유지보수/.test(combined)) return "대행.서비스";
  if (/제휴|파트너|총판|모집|협력/.test(combined)) return "업무제휴";
  return "기타";
}

function normalizeSlideRow(
  raw: Partial<AdSlide> & { id: string; title: string; expires_at: string },
): AdSlide {
  const months = Number(raw.duration_months ?? 1);
  const safeMonths = (months >= 1 && months <= 6 ? months : 1) as AdDurationMonths;
  const category = inferCategoryFromRow(raw);
  const placement: AdPlacement = isAdPlacement(raw.placement) ? raw.placement : "home";
  return {
    id: raw.id,
    owner_id: raw.owner_id ?? null,
    created_by: raw.created_by ?? null,
    placement,
    slot_order: Math.min(maxSlotForPlacement(placement), Math.max(1, Number(raw.slot_order ?? 1))),
    category,
    badge: raw.badge?.trim() || category,
    title: raw.title,
    subtitle: raw.subtitle ?? "",
    banner_image_url: raw.banner_image_url ?? null,
    body: raw.body ?? "",
    detail_image_urls: Array.isArray(raw.detail_image_urls)
      ? raw.detail_image_urls.filter(Boolean).slice(0, MAX_AD_DETAIL_IMAGES)
      : [],
    cta_label: raw.cta_label?.trim() || "상담·문의하기",
    cta_url: raw.cta_url ?? null,
    contact_name: raw.contact_name ?? "",
    contact_phone: raw.contact_phone ?? "",
    active: Boolean(raw.active),
    duration_months: safeMonths,
    starts_at: raw.starts_at ?? nowKstIso(),
    expires_at: raw.expires_at,
    created_at: raw.created_at ?? nowKstIso(),
    updated_at: raw.updated_at ?? nowKstIso(),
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

const fetchActiveSlidesSnapshot = unstable_cache(
  async (): Promise<{
    schemaMissing: boolean;
    hasRegisteredRows: boolean;
    legacyShared: boolean;
    slides: AdSlide[];
  }> => {
    const admin = createAdminClient();
    const publicClient = createPublicClient();
    const client = publicClient ?? admin;
    if (!client) {
      return { schemaMissing: false, hasRegisteredRows: false, legacyShared: false, slides: [] };
    }

    const nowIso = nowKstIso();
    const runSelect = (columns: string) =>
      client
        .from("ad_slides")
        .select(columns)
        .eq("active", true)
        .lte("starts_at", nowIso)
        .gt("expires_at", nowIso)
        .order("slot_order", { ascending: true })
        .order("updated_at", { ascending: false })
        .limit(120);

    let legacyShared = false;
    let activeRes = await runSelect(AD_SLIDE_COLUMNS);
    if (activeRes.error && isPlacementColumnMissingError(activeRes.error.message, activeRes.error.code)) {
      legacyShared = true;
      activeRes = await runSelect(AD_SLIDE_COLUMNS_NO_PLACEMENT);
    }

    let activeData: unknown = activeRes.data;
    let activeError = activeRes.error;

    if (activeError && isCategoryColumnMissingError(activeError.message, activeError.code)) {
      const fallbackRes = await runSelect(LEGACY_AD_SLIDE_COLUMNS);
      activeData = fallbackRes.data;
      activeError = fallbackRes.error;
      legacyShared = true;
    }

    const anyCountRes = await (admin ?? client)
      .from("ad_slides")
      .select("id", { count: "exact", head: true });

    if (activeError) {
      if (isAdsTableMissingError(activeError.message, activeError.code)) {
        return { schemaMissing: true, hasRegisteredRows: false, legacyShared, slides: [] };
      }
      return { schemaMissing: false, hasRegisteredRows: false, legacyShared, slides: [] };
    }

    const rawRows = (activeData ?? []) as Array<
      Partial<AdSlide> & { id: string; title: string; expires_at: string }
    >;
    let normalized = rawRows.map(normalizeSlideRow);

    if (admin && normalized.some((item) => item.owner_id)) {
      const ownerIds = Array.from(
        new Set(normalized.map((item) => item.owner_id).filter(Boolean)),
      ) as string[];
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

    normalized = await hideSlidesOutsidePartnerWindow(normalized);

    return {
      schemaMissing: false,
      hasRegisteredRows: (anyCountRes.count ?? rawRows.length) > 0,
      legacyShared,
      slides: normalized,
    };
  },
  ["active-ad-slides"],
  { tags: ["ads"], revalidate: 60 },
);

function pickLiveSlides(slides: AdSlide[], placement: AdPlacement, legacyShared: boolean) {
  const scoped =
    legacyShared && placement !== "jobs"
      ? slides
      : slides.filter((slide) => slide.placement === placement);
  const live = scoped.filter((slide) => isAdSlideCurrentlyLive(slide));
  if (placement === "market") {
    return [...live].sort(
      (a, b) => a.slot_order - b.slot_order || Date.parse(b.updated_at) - Date.parse(a.updated_at),
    );
  }

  const chosen = new Map<number, AdSlide>();
  for (const slide of live) {
    if (slide.slot_order < 1 || slide.slot_order > MAX_HOME_AD_SLIDES) continue;
    const prev = chosen.get(slide.slot_order);
    if (!prev || Date.parse(slide.updated_at) >= Date.parse(prev.updated_at)) {
      chosen.set(slide.slot_order, slide);
    }
  }
  return [1, 2, 3, 4]
    .map((slot) => chosen.get(slot))
    .filter((slide): slide is AdSlide => Boolean(slide));
}

export async function getHomeAdSlides(): Promise<{
  slides: AdSlide[];
  usingPlaceholders: boolean;
  schemaMissing: boolean;
}> {
  const snapshot = await fetchActiveSlidesSnapshot();
  const liveSlides = pickLiveSlides(snapshot.slides, "home", snapshot.legacyShared);

  if (liveSlides.length > 0) {
    return {
      slides: liveSlides,
      usingPlaceholders: false,
      schemaMissing: snapshot.schemaMissing,
    };
  }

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

export async function getMarketAdSlides(): Promise<{
  slides: AdSlide[];
  usingPlaceholders: boolean;
  schemaMissing: boolean;
}> {
  const snapshot = await fetchActiveSlidesSnapshot();
  const liveSlides = pickLiveSlides(snapshot.slides, "market", snapshot.legacyShared);

  if (liveSlides.length > 0) {
    return {
      slides: liveSlides,
      usingPlaceholders: false,
      schemaMissing: snapshot.schemaMissing,
    };
  }

  if (!snapshot.hasRegisteredRows) {
    return {
      slides: PLACEHOLDER_AD_SLIDES.map((slide) => ({ ...slide, placement: "market" as const })),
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

export async function getJobsAdSlides(): Promise<{
  slides: AdSlide[];
  schemaMissing: boolean;
}> {
  const snapshot = await fetchActiveSlidesSnapshot();
  return {
    slides: pickLiveSlides(snapshot.slides, "jobs", snapshot.legacyShared),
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
  let { data, error } = await supabase
    .from("ad_slides")
    .select(AD_SLIDE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error && isPlacementColumnMissingError(error.message, error.code)) {
    const withoutPlacement = await supabase
      .from("ad_slides")
      .select(AD_SLIDE_COLUMNS_NO_PLACEMENT)
      .eq("id", id)
      .maybeSingle();
    data = withoutPlacement.data as typeof data;
    error = withoutPlacement.error;
  }

  if (error && isCategoryColumnMissingError(error.message, error.code)) {
    const fallback = await supabase
      .from("ad_slides")
      .select(LEGACY_AD_SLIDE_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    data = fallback.data as typeof data;
    error = fallback.error;
  }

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

  const slide = normalizeSlideRow(
    data as Partial<AdSlide> & { id: string; title: string; expires_at: string },
  );
  const nowMs = Date.now();
  const isOwner = Boolean(viewer?.userId && slide.owner_id === viewer.userId);
  const canPrivilegeView = Boolean(viewer?.isAdmin || isOwner);
  const partnerHidden = await partnerSlideIsHidden(slide.id, nowMs);
  const isLive = isAdSlideCurrentlyLive(slide, nowMs) && !partnerHidden;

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

  const buildQuery = (cols: string) => {
    let q = supabase
      .from("ad_slides")
      .select(cols)
      .order("slot_order", { ascending: true })
      .order("updated_at", { ascending: false });
    if (!options.isAdmin) {
      q = q.eq("owner_id", options.userId);
    }
    return q;
  };

  const nowIso = toKstIsoString(fetchedAtMs);
  let initialRes = await buildQuery(AD_SLIDE_COLUMNS);
  if (initialRes.error && isPlacementColumnMissingError(initialRes.error.message, initialRes.error.code)) {
    initialRes = await buildQuery(AD_SLIDE_COLUMNS_NO_PLACEMENT);
  }

  const activeCountRes = await supabase
    .from("ad_slides")
    .select("id", { count: "exact", head: true })
    .eq("active", true)
    .lte("starts_at", nowIso)
    .gt("expires_at", nowIso);

  let data = initialRes.data;
  let error = initialRes.error;

  if (error && isCategoryColumnMissingError(error.message, error.code)) {
    const fallback = await buildQuery(LEGACY_AD_SLIDE_COLUMNS);
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error) {
    if (isAdsTableMissingError(error.message, error.code)) {
      return { slides: [], activeHomeCount: 0, fetchedAtMs, schemaMissing: true, error: null };
    }
    return { slides: [], activeHomeCount: 0, fetchedAtMs, schemaMissing: false, error: error.message };
  }

  const slides = (
    (data ?? []) as unknown as Array<
      Partial<AdSlide> & { id: string; title: string; expires_at: string }
    >
  ).map(normalizeSlideRow);

  return {
    slides,
    activeHomeCount: Math.min(MAX_HOME_AD_SLIDES, activeCountRes.count ?? 0),
    fetchedAtMs,
    schemaMissing: false,
    error: null,
  };
}
