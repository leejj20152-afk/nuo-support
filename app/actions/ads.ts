"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import {
  AD_DURATION_OPTIONS,
  MAX_AD_DETAIL_IMAGES,
  getMyAdPermission,
  isAdsTableMissingError,
  isCategoryColumnMissingError,
  isPlacementColumnMissingError,
} from "@/lib/ads";
import { isAdMarketCategory, isAdPlacement, maxSlotForPlacement } from "@/lib/ads-constants";
import { addCalendarMonths, normalizePhone } from "@/lib/format";
import { nowKstIso, toKstIsoString } from "@/lib/kst";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { AdDurationMonths, AdMarketCategory, AdPlacement } from "@/lib/types";
import { optionalHttpUrl } from "@/lib/validators";

function isValidUuid(value: string) {
  return /^[0-9a-f-]{36}$/i.test(value);
}

function withoutPlacement<T extends { placement: AdPlacement }>(payload: T) {
  const { placement, ...rest } = payload;
  void placement;
  return rest;
}

function isValidDurationMonths(value: number): value is AdDurationMonths {
  return (AD_DURATION_OPTIONS as readonly number[]).includes(value);
}

export async function grantMemberAdPermission(input: {
  profileId: string;
  durationMonths: number;
  enabled: boolean;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 광고 권한을 설정할 수 있습니다." };
  }
  if (!isValidUuid(input.profileId)) {
    return { ok: false as const, message: "대상 회원 정보가 올바르지 않습니다." };
  }

  const months = Number(input.durationMonths);
  if (!isValidDurationMonths(months)) {
    return { ok: false as const, message: "노출·권한 기간은 1개월~6개월 사이로 선택해 주세요." };
  }

  const supabase = await createClient();

  if (!input.enabled) {
    const pastStart = toKstIsoString(Date.now() - 60_000);
    const endedNow = nowKstIso();
    const { error } = await supabase.from("ad_permissions").upsert(
      {
        profile_id: input.profileId,
        enabled: false,
        duration_months: months,
        starts_at: pastStart,
        expires_at: endedNow,
        granted_by: session.user.id,
      },
      { onConflict: "profile_id" },
    );

    if (error) {
      if (isAdsTableMissingError(error.message, error.code)) {
        return {
          ok: false as const,
          message: "DB에 광고 권한 테이블이 아직 없습니다. supabase/migrate-ads.sql을 먼저 실행해 주세요.",
        };
      }
      return { ok: false as const, message: "권한 해제 처리에 실패했습니다." };
    }

    revalidateTag("ads", { expire: 0 });
    revalidatePath("/");
    revalidatePath("/market");
    revalidatePath("/jobs");
    revalidatePath("/admin");
    revalidatePath("/me");
    revalidatePath("/ads/manage");
    return { ok: true as const };
  }

  const startsAt = new Date();
  const expiresAt = addCalendarMonths(startsAt, months);

  const { error } = await supabase.from("ad_permissions").upsert(
    {
      profile_id: input.profileId,
      enabled: true,
      duration_months: months,
      starts_at: toKstIsoString(startsAt),
      expires_at: toKstIsoString(expiresAt),
      granted_by: session.user.id,
    },
    { onConflict: "profile_id" },
  );

  if (error) {
    if (isAdsTableMissingError(error.message, error.code)) {
      return {
        ok: false as const,
        message: "DB에 광고 권한 테이블이 아직 없습니다. supabase/migrate-ads.sql을 먼저 실행해 주세요.",
      };
    }
    return { ok: false as const, message: "광고 권한 부여에 실패했습니다." };
  }

  revalidateTag("ads", { expire: 0 });
  revalidatePath("/");
    revalidatePath("/market");
    revalidatePath("/jobs");
    revalidatePath("/admin");
    revalidatePath("/me");
    revalidatePath("/ads/manage");
    return { ok: true as const, expiresAt: toKstIsoString(expiresAt) };
}

export async function saveAdSlide(input: {
  id?: string;
  placement?: string;
  slotOrder: number;
  category: string;
  badge?: string;
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  body: string;
  detailImageUrls: string[];
  ctaLabel: string;
  ctaUrl: string;
  contactName: string;
  contactPhone: string;
  active: boolean;
  durationMonths: number;
  resetPeriod?: boolean;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }

  const isAdmin = session.profile.is_admin;
  const myPerm = isAdmin ? null : await getMyAdPermission(session.user.id);
  if (!isAdmin && !myPerm?.active) {
    return {
      ok: false as const,
      message: "관리자 또는 유효한 광고 권한(1~6개월)이 부여된 회원만 등록·수정할 수 있습니다.",
    };
  }

  const placement: AdPlacement = isAdPlacement(input.placement) ? input.placement : "home";
  const slotLimit = maxSlotForPlacement(placement);
  const slotOrder = Number(input.slotOrder);
  if (!Number.isInteger(slotOrder) || slotOrder < 1 || slotOrder > slotLimit) {
    return {
      ok: false as const,
      message:
        placement === "market"
          ? "마켓 배너 정렬 순서는 1~99 사이로 선택해 주세요."
          : placement === "jobs"
            ? "내 의뢰 슬라이드는 1~4번 중 하나를 선택해 주세요."
            : "홈 슬라이드 순서는 1~4 사이로 선택해 주세요.",
    };
  }

  if (!isAdMarketCategory(input.category)) {
    return {
      ok: false as const,
      message: "마켓 카테고리(POS 및 주변기기 · 소모품 · 대행.서비스 · 업무제휴 · 기타)를 선택해 주세요.",
    };
  }
  const category: AdMarketCategory = input.category;

  const durationMonths = Number(input.durationMonths);
  if (!isValidDurationMonths(durationMonths)) {
    return { ok: false as const, message: "노출 기간은 최소 1개월~최대 6개월 사이로 선택해 주세요." };
  }

  const badge = (input.badge ?? "").trim() || category;
  if (badge.length > 24) {
    return { ok: false as const, message: "배지 문구는 24자 이하로 입력해 주세요." };
  }

  const title = input.title.trim();
  if (title.length < 2 || title.length > 80) {
    return { ok: false as const, message: "광고 제목을 2자 이상 80자 이하로 입력해 주세요." };
  }

  const subtitle = input.subtitle.trim();
  if (subtitle.length > 140) {
    return { ok: false as const, message: "요약 부제목은 140자 이하로 입력해 주세요." };
  }

  const body = input.body.trim();
  if (body.length > 5000) {
    return { ok: false as const, message: "랜딩페이지 본문 설명은 5,000자 이하로 입력해 주세요." };
  }

  const bannerUrlCheck = optionalHttpUrl(input.bannerImageUrl);
  if (!bannerUrlCheck.ok) return bannerUrlCheck;

  if (!Array.isArray(input.detailImageUrls) || input.detailImageUrls.length > MAX_AD_DETAIL_IMAGES) {
    return {
      ok: false as const,
      message: `랜딩페이지 상세 이미지는 최대 ${MAX_AD_DETAIL_IMAGES}장까지 첨부할 수 있습니다.`,
    };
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

  const contactName = input.contactName.trim();
  if (contactName.length > 60) {
    return { ok: false as const, message: "담당자/업체명은 60자 이하로 입력해 주세요." };
  }

  const rawPhone = input.contactPhone.trim();
  const normalizedDigits = rawPhone ? normalizePhone(rawPhone) : "";
  if (rawPhone && (normalizedDigits.length < 8 || normalizedDigits.length > 12)) {
    return { ok: false as const, message: "문의 연락처 숫자를 정확히 입력해 주세요." };
  }

  const supabase = await createClient();
  const editingId = input.id?.trim() || "";
  if (editingId && !isValidUuid(editingId)) {
    return { ok: false as const, message: "수정할 광고 ID가 올바르지 않습니다." };
  }

  const now = new Date();
  let startsAt = now;
  let expiresAt = addCalendarMonths(startsAt, durationMonths);

  if (editingId) {
    const { data: existing, error: fetchError } = await supabase
      .from("ad_slides")
      .select("id, owner_id, starts_at, expires_at, duration_months")
      .eq("id", editingId)
      .maybeSingle();

    if (fetchError || !existing) {
      return { ok: false as const, message: "수정할 광고를 찾지 못했거나 권한이 없습니다." };
    }
    if (!isAdmin && existing.owner_id !== session.user.id) {
      return { ok: false as const, message: "본인의 광고만 수정할 수 있습니다." };
    }

    if (
      !input.resetPeriod &&
      existing.duration_months === durationMonths &&
      Date.parse(existing.expires_at) > now.getTime()
    ) {
      startsAt = new Date(existing.starts_at);
      expiresAt = new Date(existing.expires_at);
    } else {
      startsAt = now;
      expiresAt = addCalendarMonths(now, durationMonths);
    }
  }

  if (!isAdmin && myPerm?.permission) {
    const permExpiresMs = Date.parse(myPerm.permission.expires_at);
    if (!Number.isNaN(permExpiresMs) && expiresAt.getTime() > permExpiresMs) {
      expiresAt = new Date(permExpiresMs);
    }
  }

  const basePayload = {
    placement,
    slot_order: slotOrder,
    badge,
    title,
    subtitle,
    banner_image_url: bannerUrlCheck.value,
    body,
    detail_image_urls: detailUrls,
    cta_label: ctaLabel,
    cta_url: ctaUrlCheck.value,
    contact_name: contactName,
    contact_phone: normalizedDigits || rawPhone,
    active: input.active,
    duration_months: durationMonths,
    starts_at: toKstIsoString(startsAt),
    expires_at: toKstIsoString(expiresAt),
  };

  let savedId = editingId;

  if (editingId) {
    const payload: Record<string, unknown> = { ...basePayload, category };
    let { error } = await supabase.from("ad_slides").update(payload).eq("id", editingId);

    if (error && isPlacementColumnMissingError(error.message, error.code)) {
      const retry = await supabase
        .from("ad_slides")
        .update({ ...withoutPlacement(basePayload), category })
        .eq("id", editingId);
      error = retry.error;
    }

    if (error && isCategoryColumnMissingError(error.message, error.code)) {
      const fallback = await supabase
        .from("ad_slides")
        .update({ ...withoutPlacement(basePayload), badge: category })
        .eq("id", editingId);
      error = fallback.error;
    }

    if (error) {
      return { ok: false as const, message: "광고 배너 수정에 실패했습니다." };
    }
  } else {
    const insertPayload: Record<string, unknown> = {
      ...basePayload,
      category,
      owner_id: session.user.id,
      created_by: session.user.id,
    };
    let { data: inserted, error } = await supabase
      .from("ad_slides")
      .insert(insertPayload)
      .select("id")
      .single();

    if (error && isPlacementColumnMissingError(error.message, error.code)) {
      const retry = await supabase
        .from("ad_slides")
        .insert({
          ...withoutPlacement(basePayload),
          category,
          owner_id: session.user.id,
          created_by: session.user.id,
        })
        .select("id")
        .single();
      inserted = retry.data;
      error = retry.error;
    }

    if (error && isCategoryColumnMissingError(error.message, error.code)) {
      const fallback = await supabase
        .from("ad_slides")
        .insert({
          ...withoutPlacement(basePayload),
          badge: category,
          owner_id: session.user.id,
          created_by: session.user.id,
        })
        .select("id")
        .single();
      inserted = fallback.data;
      error = fallback.error;
    }

    if (error || !inserted) {
      if (error && isAdsTableMissingError(error.message, error.code)) {
        return {
          ok: false as const,
          message: "DB에 광고 테이블이 아직 없습니다. supabase/migrate-ads.sql을 먼저 실행해 주세요.",
        };
      }
      return { ok: false as const, message: "광고 배너 등록에 실패했습니다." };
    }
    savedId = inserted.id;
  }

  revalidateTag("ads", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/market");
  revalidatePath("/jobs");
  revalidatePath("/admin");
  revalidatePath("/ads/manage");
  if (savedId) revalidatePath(`/ads/${savedId}`);
  if (isAdmin && savedId) {
    await supabase
      .from("ad_partner_links")
      .update({
        placement,
        slot_order: slotOrder,
        category,
        duration_months: durationMonths,
        starts_at: basePayload.starts_at,
        expires_at: basePayload.expires_at,
      })
      .eq("slide_id", savedId);
  }
  return { ok: true as const, id: savedId };
}

export async function deleteAdSlide(id: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }
  if (!isValidUuid(id)) {
    return { ok: false as const, message: "삭제할 광고 ID가 올바르지 않습니다." };
  }

  const supabase = await createClient();
  let delQuery = supabase.from("ad_slides").delete().eq("id", id);
  if (!session.profile.is_admin) {
    delQuery = delQuery.eq("owner_id", session.user.id);
  }

  const { error } = await delQuery;
  if (error) {
    return { ok: false as const, message: "광고를 삭제하지 못했습니다." };
  }

  revalidateTag("ads", { expire: 0 });
  revalidatePath("/");
  revalidatePath("/market");
  revalidatePath("/jobs");
  revalidatePath("/admin");
  revalidatePath("/ads/manage");
  revalidatePath(`/ads/${id}`);
  return { ok: true as const };
}
