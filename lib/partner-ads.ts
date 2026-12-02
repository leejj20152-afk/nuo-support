import "server-only";

import { isAdMarketCategory, isAdPlacement } from "@/lib/ads-constants";
import { addCalendarMonths } from "@/lib/format";
import { seoulLocalToKstIso, toKstIsoString } from "@/lib/kst";
import { isPartnerToken, partnerAccessStatus, type PartnerAccess } from "@/lib/partner-link-status";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { AdDurationMonths, AdPartnerLink } from "@/lib/types";

const PARTNER_LINK_COLUMNS =
  "id, partner_name, token, placement, slot_order, category, slide_id, duration_months, starts_at, expires_at, enabled, content_published, created_at";

function isPartnerTableMissing(message?: string, code?: string) {
  if (!message && !code) return false;
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    Boolean(message?.includes("does not exist")) ||
    Boolean(message?.includes("schema cache"))
  );
}

export function partnerPeriodFromStart(startDate: string, months: number) {
  const startsAt = seoulLocalToKstIso(`${startDate.trim()}T00:00`);
  if (!startsAt) return null;
  const startMs = Date.parse(startsAt);
  if (!Number.isFinite(startMs)) return null;
  const expiresAt = toKstIsoString(addCalendarMonths(new Date(startMs), months));
  if (Date.parse(expiresAt) <= startMs) return null;
  return { startsAt, expiresAt };
}

function normalizeLink(raw: Partial<AdPartnerLink> & { id: string; partner_name: string; token: string }): AdPartnerLink | null {
  if (!isAdPlacement(raw.placement) || !isAdMarketCategory(raw.category)) return null;
  const months = Number(raw.duration_months);
  if (months < 1 || months > 6) return null;
  return {
    id: raw.id,
    partner_name: raw.partner_name,
    token: raw.token,
    placement: raw.placement,
    slot_order: Number(raw.slot_order),
    category: raw.category,
    slide_id: raw.slide_id ?? null,
    duration_months: months as AdDurationMonths,
    starts_at: raw.starts_at ?? "",
    expires_at: raw.expires_at ?? "",
    enabled: Boolean(raw.enabled),
    content_published: Boolean(raw.content_published),
    created_at: raw.created_at ?? "",
  };
}

export async function listPartnerLinksForAdmin(): Promise<{
  links: AdPartnerLink[];
  schemaMissing: boolean;
}> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ad_partner_links")
    .select(PARTNER_LINK_COLUMNS)
    .order("created_at", { ascending: false });

  if (error) {
    return {
      links: [],
      schemaMissing: isPartnerTableMissing(error.message, error.code),
    };
  }

  const links = ((data ?? []) as Array<Partial<AdPartnerLink> & { id: string; partner_name: string; token: string }>)
    .map(normalizeLink)
    .filter((link): link is AdPartnerLink => Boolean(link));
  return { links, schemaMissing: false };
}

export async function readPartnerLinkByToken(token: string): Promise<{
  link: AdPartnerLink | null;
  access: PartnerAccess | "invalid";
  schemaMissing: boolean;
}> {
  if (!isPartnerToken(token)) {
    return { link: null, access: "invalid", schemaMissing: false };
  }
  const admin = createAdminClient();
  if (!admin) return { link: null, access: "invalid", schemaMissing: false };

  const { data, error } = await admin
    .from("ad_partner_links")
    .select(PARTNER_LINK_COLUMNS)
    .eq("token", token)
    .maybeSingle();

  if (error) {
    return {
      link: null,
      access: "invalid",
      schemaMissing: isPartnerTableMissing(error.message, error.code),
    };
  }
  if (!data) return { link: null, access: "invalid", schemaMissing: false };

  const link = normalizeLink(data as Partial<AdPartnerLink> & { id: string; partner_name: string; token: string });
  if (!link) return { link: null, access: "invalid", schemaMissing: false };
  return { link, access: partnerAccessStatus(link), schemaMissing: false };
}

export async function partnerSlideIsHidden(slideId: string, nowMs = Date.now()) {
  const admin = createAdminClient();
  if (!admin) return false;
  const { data, error } = await admin
    .from("ad_partner_links")
    .select("enabled, starts_at, expires_at")
    .eq("slide_id", slideId)
    .maybeSingle();
  if (error || !data) return false;
  return partnerAccessStatus(data as { enabled: boolean; starts_at: string; expires_at: string }, nowMs) !== "active";
}

export async function hideSlidesOutsidePartnerWindow<T extends { id: string }>(slides: T[], nowMs = Date.now()) {
  if (slides.length === 0) return slides;
  const admin = createAdminClient();
  if (!admin) return slides;
  const { data, error } = await admin
    .from("ad_partner_links")
    .select("slide_id, enabled, starts_at, expires_at")
    .in(
      "slide_id",
      slides.map((slide) => slide.id),
    );
  if (error || !data) return slides;

  const blocked = new Set<string>();
  for (const row of data as Array<{ slide_id: string; enabled: boolean; starts_at: string; expires_at: string }>) {
    if (!row.slide_id) continue;
    if (partnerAccessStatus(row, nowMs) !== "active") blocked.add(row.slide_id);
  }
  if (blocked.size === 0) return slides;
  return slides.filter((slide) => !blocked.has(slide.id));
}

export async function partnerUploadAllowed(token: string) {
  if (!isPartnerToken(token)) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const found = await admin
    .from("ad_partner_links")
    .select("id, enabled, starts_at, expires_at")
    .eq("token", token)
    .maybeSingle();
  if (found.error || !found.data?.enabled) return null;
  const nowMs = Date.now();
  const startsMs = Date.parse(found.data.starts_at);
  const expiresMs = Date.parse(found.data.expires_at);
  if (Number.isNaN(startsMs) || Number.isNaN(expiresMs) || startsMs > nowMs || expiresMs <= nowMs) {
    return null;
  }
  return { linkId: found.data.id as string };
}

export type PartnerBannerDraft = {
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  body: string;
  detailImageUrls: string[];
  ctaLabel: string;
  ctaUrl: string;
};

export async function getPartnerEditorState(token: string) {
  const found = await readPartnerLinkByToken(token);
  if (!found.link || !found.link.slide_id || found.access === "invalid" || found.access === "disabled") {
    return { ...found, draft: null as PartnerBannerDraft | null };
  }
  const admin = createAdminClient();
  if (!admin) return { ...found, draft: null as PartnerBannerDraft | null };
  const slideRes = await admin
    .from("ad_slides")
    .select("title, subtitle, banner_image_url, body, detail_image_urls, cta_label, cta_url")
    .eq("id", found.link.slide_id)
    .maybeSingle();
  const row = slideRes.data;
  if (!row) return { ...found, draft: null as PartnerBannerDraft | null };
  return {
    ...found,
    draft: {
      title: row.title ?? "",
      subtitle: row.subtitle ?? "",
      bannerImageUrl: row.banner_image_url ?? "",
      body: row.body ?? "",
      detailImageUrls: Array.isArray(row.detail_image_urls) ? row.detail_image_urls.filter(Boolean) : [],
      ctaLabel: row.cta_label ?? "상담·문의하기",
      ctaUrl: row.cta_url ?? "",
    } satisfies PartnerBannerDraft,
  };
}
