"use server";

import { randomBytes } from "crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { MAX_AD_DETAIL_IMAGES } from "@/lib/ads";
import { isAdMarketCategory, isAdPlacement, maxSlotForPlacement } from "@/lib/ads-constants";
import { partnerPeriodFromStart } from "@/lib/partner-ads";
import { isPartnerToken, placementSlotLabel } from "@/lib/partner-link-status";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { AdDurationMonths, AdMarketCategory, AdPlacement } from "@/lib/types";
import { optionalHttpUrl } from "@/lib/validators";

function isValidUuid(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value);
}

function isValidDuration(value: number): value is AdDurationMonths {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}

function revalidateAds(slideId?: string | null) {
  revalidateTag("ads", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/market");
  revalidatePath("/jobs");
  revalidatePath("/ads/manage");
  if (slideId) revalidatePath(`/ads/${slideId}`);
}

async function requireAdmin() {
  const session = await getSessionContext({ includeRegions: false });
  const user = session.user;
  if (!user || !session.profile?.is_admin) return null;
  return { userId: user.id };
}

function missingTableMessage() {
  return "DB에 제휴 편집 링크 테이블이 아직 없습니다. supabase/migrate-ad-partner-links.sql을 먼저 실행해 주세요.";
}

export async function createPartnerEditLink(input: {
  partnerName: string;
  placement: string;
  slotOrder: number;
  category: string;
  durationMonths: number;
  startDate: string;
}) {
  const session = await requireAdmin();
  if (!session) return { ok: false as const, message: "관리자만 제휴 편집 링크를 만들 수 있습니다." };

  const partnerName = input.partnerName.trim();
  if (partnerName.length < 2 || partnerName.length > 60) {
    return { ok: false as const, message: "제휴사명은 2자 이상 60자 이하로 입력해 주세요." };
  }
  if (!isAdPlacement(input.placement)) {
    return { ok: false as const, message: "배너 위치(홈/마켓/내 의뢰)를 선택해 주세요." };
  }
  const placement: AdPlacement = input.placement;
  const slotOrder = Number(input.slotOrder);
  const slotLimit = maxSlotForPlacement(placement);
  if (!Number.isInteger(slotOrder) || slotOrder < 1 || slotOrder > slotLimit) {
    return { ok: false as const, message: `${placementSlotLabel(placement, 1)} 슬롯 범위가 올바르지 않습니다.` };
  }
  if (!isAdMarketCategory(input.category)) {
    return { ok: false as const, message: "마켓 카테고리를 선택해 주세요." };
  }
  const category: AdMarketCategory = input.category;
  const durationMonths = Number(input.durationMonths);
  if (!isValidDuration(durationMonths)) {
    return { ok: false as const, message: "게재 기간은 1개월~6개월 사이로 선택해 주세요." };
  }
  const period = partnerPeriodFromStart(input.startDate, durationMonths);
  if (!period) return { ok: false as const, message: "시작일을 올바르게 선택해 주세요." };

  const supabase = await createClient();
  const slideInsert = await supabase
    .from("ad_slides")
    .insert({
      owner_id: session.userId,
      created_by: session.userId,
      placement,
      slot_order: slotOrder,
      category,
      badge: category,
      title: partnerName,
      subtitle: "",
      banner_image_url: null,
      body: "",
      detail_image_urls: [],
      cta_label: "상담·문의하기",
      cta_url: null,
      contact_name: "",
      contact_phone: "",
      active: false,
      duration_months: durationMonths,
      starts_at: period.startsAt,
      expires_at: period.expiresAt,
    })
    .select("id")
    .single();

  if (slideInsert.error || !slideInsert.data) {
    return { ok: false as const, message: "제휴 배너 슬롯을 만들지 못했습니다." };
  }

  const token = randomBytes(32).toString("base64url");
  const linkInsert = await supabase
    .from("ad_partner_links")
    .insert({
      partner_name: partnerName,
      token,
      placement,
      slot_order: slotOrder,
      category,
      slide_id: slideInsert.data.id,
      duration_months: durationMonths,
      starts_at: period.startsAt,
      expires_at: period.expiresAt,
      enabled: true,
      content_published: false,
      created_by: session.userId,
    })
    .select("id")
    .single();

  if (linkInsert.error || !linkInsert.data) {
    await supabase.from("ad_slides").delete().eq("id", slideInsert.data.id);
    const missing = linkInsert.error?.code === "PGRST205" || linkInsert.error?.code === "42P01";
    return {
      ok: false as const,
      message: missing ? missingTableMessage() : "제휴 편집 링크를 저장하지 못했습니다.",
    };
  }

  revalidateAds(slideInsert.data.id);
  return {
    ok: true as const,
    id: linkInsert.data.id,
    path: `/ads/partner/${token}`,
  };
}

export async function updatePartnerEditPeriod(input: {
  id: string;
  durationMonths: number;
  startDate: string;
}) {
  const session = await requireAdmin();
  if (!session) return { ok: false as const, message: "관리자만 게재 기간을 바꿀 수 있습니다." };
  if (!isValidUuid(input.id)) return { ok: false as const, message: "링크 정보가 올바르지 않습니다." };
  const durationMonths = Number(input.durationMonths);
  if (!isValidDuration(durationMonths)) {
    return { ok: false as const, message: "게재 기간은 1개월~6개월 사이로 선택해 주세요." };
  }
  const period = partnerPeriodFromStart(input.startDate, durationMonths);
  if (!period) return { ok: false as const, message: "시작일을 올바르게 선택해 주세요." };

  const supabase = await createClient();
  const existing = await supabase
    .from("ad_partner_links")
    .select("id, slide_id, content_published")
    .eq("id", input.id)
    .maybeSingle();
  if (existing.error || !existing.data) {
    return { ok: false as const, message: "제휴 편집 링크를 찾지 못했습니다." };
  }

  const linkUpdate = await supabase
    .from("ad_partner_links")
    .update({
      duration_months: durationMonths,
      starts_at: period.startsAt,
      expires_at: period.expiresAt,
      enabled: true,
    })
    .eq("id", input.id);
  if (linkUpdate.error) return { ok: false as const, message: "게재 기간을 저장하지 못했습니다." };

  if (existing.data.slide_id) {
    await supabase
      .from("ad_slides")
      .update({
        duration_months: durationMonths,
        starts_at: period.startsAt,
        expires_at: period.expiresAt,
        active: Boolean(existing.data.content_published),
      })
      .eq("id", existing.data.slide_id);
  }

  revalidateAds(existing.data.slide_id);
  return { ok: true as const };
}

export async function revokePartnerEditLink(id: string) {
  const session = await requireAdmin();
  if (!session) return { ok: false as const, message: "관리자만 제휴 링크를 차단할 수 있습니다." };
  if (!isValidUuid(id)) return { ok: false as const, message: "링크 정보가 올바르지 않습니다." };

  const supabase = await createClient();
  const existing = await supabase
    .from("ad_partner_links")
    .select("id, slide_id")
    .eq("id", id)
    .maybeSingle();
  if (existing.error || !existing.data) {
    return { ok: false as const, message: "제휴 편집 링크를 찾지 못했습니다." };
  }

  const linkUpdate = await supabase.from("ad_partner_links").update({ enabled: false }).eq("id", id);
  if (linkUpdate.error) return { ok: false as const, message: "편집 링크를 차단하지 못했습니다." };
  if (existing.data.slide_id) {
    await supabase.from("ad_slides").update({ active: false }).eq("id", existing.data.slide_id);
  }
  revalidateAds(existing.data.slide_id);
  return { ok: true as const };
}

export async function regeneratePartnerEditLink(id: string) {
  const session = await requireAdmin();
  if (!session) return { ok: false as const, message: "관리자만 편집 링크를 다시 발급할 수 있습니다." };
  if (!isValidUuid(id)) return { ok: false as const, message: "링크 정보가 올바르지 않습니다." };

  const token = randomBytes(32).toString("base64url");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ad_partner_links")
    .update({ token })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false as const, message: "편집 링크를 다시 발급하지 못했습니다." };
  revalidateAds();
  return { ok: true as const, path: `/ads/partner/${token}` };
}

export async function deletePartnerEditLink(id: string) {
  const session = await requireAdmin();
  if (!session) return { ok: false as const, message: "관리자만 제휴 링크를 삭제할 수 있습니다." };
  if (!isValidUuid(id)) return { ok: false as const, message: "링크 정보가 올바르지 않습니다." };

  const supabase = await createClient();
  const existing = await supabase
    .from("ad_partner_links")
    .select("id, slide_id")
    .eq("id", id)
    .maybeSingle();
  if (existing.error || !existing.data) {
    return { ok: false as const, message: "제휴 편집 링크를 찾지 못했습니다." };
  }

  if (existing.data.slide_id) {
    const removed = await supabase.from("ad_slides").delete().eq("id", existing.data.slide_id);
    if (removed.error) return { ok: false as const, message: "연결된 배너를 삭제하지 못했습니다." };
  } else {
    const removed = await supabase.from("ad_partner_links").delete().eq("id", id);
    if (removed.error) return { ok: false as const, message: "제휴 편집 링크를 삭제하지 못했습니다." };
  }

  revalidateAds(existing.data.slide_id);
  return { ok: true as const };
}

export async function savePartnerBanner(input: {
  token: string;
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  body: string;
  detailImageUrls: string[];
  ctaLabel: string;
  ctaUrl: string;
}) {
  if (!isPartnerToken(input.token)) {
    return { ok: false as const, message: "편집 링크가 올바르지 않습니다." };
  }
  const admin = createAdminClient();
  if (!admin) return { ok: false as const, message: "저장 기능을 사용할 수 없습니다." };

  const found = await admin
    .from("ad_partner_links")
    .select("id, slide_id, enabled, starts_at, expires_at, content_published")
    .eq("token", input.token)
    .maybeSingle();
  if (found.error || !found.data?.slide_id) {
    return { ok: false as const, message: "편집 링크가 올바르지 않습니다." };
  }

  const link = found.data;
  const nowMs = Date.now();
  if (!link.enabled) {
    return { ok: false as const, message: "이 편집 링크는 더 이상 사용할 수 없습니다." };
  }
  const startsMs = Date.parse(link.starts_at);
  const expiresMs = Date.parse(link.expires_at);
  if (Number.isNaN(expiresMs) || expiresMs <= nowMs) {
    return { ok: false as const, message: "게재 기간이 만료되어 수정할 수 없습니다." };
  }
  if (Number.isNaN(startsMs) || startsMs > nowMs) {
    return { ok: false as const, message: "게재 기간이 시작되기 전에는 수정할 수 없습니다." };
  }

  const title = input.title.trim();
  if (title.length < 2 || title.length > 80) {
    return { ok: false as const, message: "홍보 제목을 2자 이상 80자 이하로 입력해 주세요." };
  }
  const subtitle = input.subtitle.trim();
  if (subtitle.length > 140) {
    return { ok: false as const, message: "요약 문구는 140자 이하로 입력해 주세요." };
  }
  const body = input.body.trim();
  if (body.length > 5000) {
    return { ok: false as const, message: "안내 문구는 5,000자 이하로 입력해 주세요." };
  }
  const bannerUrlCheck = optionalHttpUrl(input.bannerImageUrl);
  if (!bannerUrlCheck.ok) return bannerUrlCheck;
  if (!Array.isArray(input.detailImageUrls) || input.detailImageUrls.length > MAX_AD_DETAIL_IMAGES) {
    return { ok: false as const, message: `상세 이미지는 최대 ${MAX_AD_DETAIL_IMAGES}장까지 등록할 수 있습니다.` };
  }
  const detailUrls: string[] = [];
  for (const rawUrl of input.detailImageUrls) {
    const parsed = optionalHttpUrl(rawUrl);
    if (!parsed.ok) return parsed;
    if (parsed.value) detailUrls.push(parsed.value);
  }
  const ctaLabel = input.ctaLabel.trim() || "상담·문의하기";
  if (ctaLabel.length > 30) {
    return { ok: false as const, message: "버튼 문구는 30자 이하로 입력해 주세요." };
  }
  const ctaUrlCheck = optionalHttpUrl(input.ctaUrl);
  if (!ctaUrlCheck.ok) return ctaUrlCheck;

  const firstPublish = !link.content_published;
  const saved = await admin
    .from("ad_slides")
    .update({
      title,
      subtitle,
      banner_image_url: bannerUrlCheck.value,
      body,
      detail_image_urls: detailUrls,
      cta_label: ctaLabel,
      cta_url: ctaUrlCheck.value,
      ...(firstPublish ? { active: true } : {}),
    })
    .eq("id", link.slide_id);
  if (saved.error) return { ok: false as const, message: "배너를 저장하지 못했습니다." };

  if (firstPublish) {
    await admin.from("ad_partner_links").update({ content_published: true }).eq("id", link.id);
  }

  revalidateAds(link.slide_id);
  revalidatePath(`/ads/partner/${input.token}`);
  return { ok: true as const };
}
