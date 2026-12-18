"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  isDirectTradeCategory,
  isDirectTradeCondition,
  isDirectTradeMethod,
  isDirectTradeStatus,
  MAX_DIRECT_TRADE_IMAGES,
} from "@/lib/direct-trade";
import {
  isDirectTradeTableMissing,
  isMissingCompletedAtColumn,
  removeDirectTradeStorageFiles,
} from "@/lib/direct-trade-data";
import { displayLabel, formatWon } from "@/lib/format";
import { sendPushToProfile } from "@/lib/push";
import { isKnownRegion, isSido } from "@/lib/regions";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;

export type SaveDirectTradeInput = {
  id?: string;
  title: string;
  category: string;
  itemCondition: string;
  isFree: boolean;
  price: number;
  sido: string;
  sigungu: string;
  tradeMethod: string;
  description: string;
  imageUrls: string[];
};

function validateImageUrls(
  rawUrls: unknown,
): { ok: true; urls: string[] } | { ok: false; message: string } {
  if (!Array.isArray(rawUrls)) {
    return { ok: true, urls: [] };
  }
  const cleaned = rawUrls
    .filter((u): u is string => typeof u === "string")
    .map((u) => u.trim())
    .filter(Boolean);

  if (cleaned.length > MAX_DIRECT_TRADE_IMAGES) {
    return {
      ok: false,
      message: `사진은 최대 ${MAX_DIRECT_TRADE_IMAGES}장까지 등록할 수 있습니다.`,
    };
  }
  for (const url of cleaned) {
    if (url.length > 1000 || !/^https?:\/\//i.test(url)) {
      return { ok: false, message: "올바르지 않은 이미지 주소가 포함되어 있습니다." };
    }
  }
  return { ok: true, urls: cleaned };
}

export async function saveDirectTradePost(input: SaveDirectTradeInput) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 승인 회원만 물건을 등록할 수 있습니다." };
  }

  const isAdmin = session.profile.is_admin;
  const approved = session.profile.status === "approved" || isAdmin;
  if (!approved) {
    return {
      ok: false as const,
      message: "관리자 승인이 완료된 회원만 직거래 물건을 등록할 수 있습니다.",
    };
  }

  const title = (input.title ?? "").replace(/\s+/g, " ").trim();
  if (title.length < 2 || title.length > 100) {
    return { ok: false as const, message: "제목은 2자 이상 100자 이하로 입력해 주세요." };
  }

  if (!isDirectTradeCategory(input.category)) {
    return { ok: false as const, message: "카테고리를 선택해 주세요." };
  }

  if (!isDirectTradeCondition(input.itemCondition)) {
    return { ok: false as const, message: "물품 상태(상/중/하)를 선택해 주세요." };
  }

  const isFree = Boolean(input.isFree);
  const numericPrice = isFree ? 0 : Math.trunc(Number(input.price));
  if (!isFree) {
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return {
        ok: false as const,
        message: "희망 가격을 1원 이상 입력하거나 '나눔'을 선택해 주세요.",
      };
    }
    if (numericPrice > 100_000_000) {
      return { ok: false as const, message: "희망 가격은 1억원 이하로 입력해 주세요." };
    }
  }

  const sido = (input.sido ?? "").trim();
  const sigungu = (input.sigungu ?? "").trim() || "전체";
  if (!isSido(sido)) {
    return { ok: false as const, message: "거래 지역(시/도)을 선택해 주세요." };
  }
  if (sigungu !== "전체" && !isKnownRegion(sido, sigungu)) {
    return { ok: false as const, message: "거래 지역(시/군/구) 선택이 올바르지 않습니다." };
  }

  if (!isDirectTradeMethod(input.tradeMethod)) {
    return { ok: false as const, message: "거래 방식(직거래/택배 가능)을 선택해 주세요." };
  }

  const description = (input.description ?? "").trim();
  if (description.length < 2 || description.length > 3000) {
    return { ok: false as const, message: "상세 설명은 2자 이상 3,000자 이하로 입력해 주세요." };
  }

  const imagesCheck = validateImageUrls(input.imageUrls);
  if (!imagesCheck.ok) return imagesCheck;

  const supabase = await createClient();
  const sellerLabel = displayLabel(
    session.profile.member_type,
    session.profile.company_name,
    session.profile.contact_name,
  );

  if (input.id) {
    if (!UUID_RE.test(input.id)) {
      return { ok: false as const, message: "수정할 게시글을 찾지 못했습니다." };
    }

    const admin = createAdminClient();
    const checkClient = admin ?? supabase;
    const { data: existing, error: fetchError } = await checkClient
      .from("direct_trade_posts")
      .select("id, seller_id, image_urls")
      .eq("id", input.id)
      .maybeSingle();

    if (fetchError || !existing) {
      return { ok: false as const, message: "수정할 게시글을 찾지 못했습니다." };
    }
    if (existing.seller_id !== session.user.id && !isAdmin) {
      return { ok: false as const, message: "본인이 등록한 게시글만 수정할 수 있습니다." };
    }

    const updatePayload: Record<string, unknown> = {
      title,
      category: input.category,
      item_condition: input.itemCondition,
      is_free: isFree,
      price: numericPrice,
      sido,
      sigungu,
      trade_method: input.tradeMethod,
      description,
      image_urls: imagesCheck.urls,
    };
    if (existing.seller_id === session.user.id) {
      updatePayload.seller_label = sellerLabel;
    }

    const { error: updateError } = await supabase
      .from("direct_trade_posts")
      .update(updatePayload)
      .eq("id", input.id);

    if (updateError) {
      console.error(`[direct-trade] 게시글 수정 실패 (${updateError.message})`);
      return { ok: false as const, message: "게시글을 수정하지 못했습니다. 잠시 후 다시 시도해 주세요." };
    }

    const prevUrls = Array.isArray(existing.image_urls)
      ? (existing.image_urls as string[])
      : [];
    const removedUrls = prevUrls.filter((u) => !imagesCheck.urls.includes(u));
    if (removedUrls.length > 0) {
      after(async () => {
        await removeDirectTradeStorageFiles(removedUrls);
      });
    }

    revalidatePath("/market-direct");
    revalidatePath(`/market-direct/${input.id}`);
    return { ok: true as const, id: input.id };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("direct_trade_posts")
    .insert({
      seller_id: session.user.id,
      seller_label: sellerLabel,
      title,
      category: input.category,
      item_condition: input.itemCondition,
      is_free: isFree,
      price: numericPrice,
      sido,
      sigungu,
      trade_method: input.tradeMethod,
      description,
      image_urls: imagesCheck.urls,
      status: "selling",
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    if (insertError && isDirectTradeTableMissing(insertError.message, insertError.code)) {
      return {
        ok: false as const,
        message:
          "직거래 DB 테이블이 아직 생성되지 않았습니다. Supabase SQL Editor에서 supabase/migrate-direct-trade.sql을 실행해 주세요.",
      };
    }
    console.error(`[direct-trade] 게시글 등록 실패 (${insertError?.message ?? "unknown"})`);
    return { ok: false as const, message: "물건을 등록하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  revalidatePath("/market-direct");
  return { ok: true as const, id: inserted.id as string };
}

export async function updateDirectTradeStatus(input: { postId: string; status: string }) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }
  if (!UUID_RE.test(input.postId) || !isDirectTradeStatus(input.status)) {
    return { ok: false as const, message: "변경할 상태 정보가 올바르지 않습니다." };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const checkClient = admin ?? supabase;

  const { data: existing, error: fetchError } = await checkClient
    .from("direct_trade_posts")
    .select("id, seller_id")
    .eq("id", input.postId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false as const, message: "게시글을 찾지 못했습니다." };
  }

  const isAdmin = session.profile.is_admin;
  if (existing.seller_id !== session.user.id && !isAdmin) {
    return { ok: false as const, message: "판매자 본인만 거래 상태를 변경할 수 있습니다." };
  }
  if (!isAdmin && session.profile.status !== "approved") {
    return { ok: false as const, message: "승인된 회원만 상태를 변경할 수 있습니다." };
  }

  const completedAt = input.status === "sold" ? new Date().toISOString() : null;
  let { error } = await supabase
    .from("direct_trade_posts")
    .update({
      status: input.status,
      completed_at: completedAt,
    })
    .eq("id", input.postId);

  if (error && isMissingCompletedAtColumn(error.message, error.code)) {
    const fallback = await supabase
      .from("direct_trade_posts")
      .update({ status: input.status })
      .eq("id", input.postId);
    error = fallback.error;
  }

  if (error) {
    console.error(`[direct-trade] 상태 변경 실패 (${error.message})`);
    return { ok: false as const, message: "거래 상태를 변경하지 못했습니다." };
  }

  revalidatePath("/market-direct");
  revalidatePath(`/market-direct/${input.postId}`);
  return { ok: true as const };
}

export async function deleteDirectTradePost(postId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }
  if (!UUID_RE.test(postId)) {
    return { ok: false as const, message: "삭제할 게시글을 찾지 못했습니다." };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const checkClient = admin ?? supabase;

  const { data: existing, error: fetchError } = await checkClient
    .from("direct_trade_posts")
    .select("id, seller_id, image_urls")
    .eq("id", postId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false as const, message: "삭제할 게시글을 찾지 못했습니다." };
  }

  if (existing.seller_id !== session.user.id && !session.profile.is_admin) {
    return { ok: false as const, message: "판매자 본인 또는 관리자만 삭제할 수 있습니다." };
  }

  const { error } = await supabase.from("direct_trade_posts").delete().eq("id", postId);
  if (error) {
    console.error(`[direct-trade] 게시글 삭제 실패 (${error.message})`);
    return { ok: false as const, message: "게시글을 삭제하지 못했습니다." };
  }

  const urlsToRemove = Array.isArray(existing.image_urls)
    ? (existing.image_urls as string[])
    : [];
  if (urlsToRemove.length > 0) {
    after(async () => {
      await removeDirectTradeStorageFiles(urlsToRemove);
    });
  }

  revalidatePath("/market-direct");
  revalidatePath(`/market-direct/${postId}`);
  return { ok: true as const };
}

export async function createDirectTradeInquiry(input: {
  postId: string;
  message: string;
  offerPrice?: number | null;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 승인 회원만 문의·거래 제안을 남길 수 있습니다." };
  }

  const approved = session.profile.status === "approved" || session.profile.is_admin;
  if (!approved) {
    return {
      ok: false as const,
      message: "관리자 승인 완료 후 문의·거래 제안을 이용할 수 있습니다.",
    };
  }

  if (!UUID_RE.test(input.postId)) {
    return { ok: false as const, message: "게시글 정보가 올바르지 않습니다." };
  }

  const message = (input.message ?? "").trim();
  if (message.length < 2 || message.length > 500) {
    return { ok: false as const, message: "문의·제안 내용은 2자 이상 500자 이하로 입력해 주세요." };
  }

  let offerPrice: number | null = null;
  if (input.offerPrice !== null && input.offerPrice !== undefined) {
    const parsed = Math.trunc(Number(input.offerPrice));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000_000) {
      return { ok: false as const, message: "제안 가격은 0원 이상 1억원 이하로 입력해 주세요." };
    }
    offerPrice = parsed;
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const checkClient = admin ?? supabase;

  const { data: post, error: postError } = await checkClient
    .from("direct_trade_posts")
    .select("id, seller_id, title, status")
    .eq("id", input.postId)
    .maybeSingle();

  if (postError || !post) {
    return { ok: false as const, message: "게시글을 찾지 못했습니다." };
  }
  if (post.seller_id === session.user.id) {
    return { ok: false as const, message: "본인이 등록한 물품에는 거래 제안을 남길 수 없습니다." };
  }
  if (post.status === "sold") {
    return { ok: false as const, message: "이미 거래완료된 물품입니다." };
  }

  const buyerLabel = displayLabel(
    session.profile.member_type,
    session.profile.company_name,
    session.profile.contact_name,
  );

  const { data: inserted, error } = await supabase
    .from("direct_trade_inquiries")
    .insert({
      post_id: input.postId,
      buyer_id: session.user.id,
      buyer_label: buyerLabel,
      message,
      offer_price: offerPrice,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    if (error && isDirectTradeTableMissing(error.message, error.code)) {
      return {
        ok: false as const,
        message:
          "직거래 문의 테이블이 아직 준비되지 않았습니다. supabase/migrate-direct-trade.sql을 실행해 주세요.",
      };
    }
    console.error(`[direct-trade] 문의 등록 실패 (${error?.message ?? "unknown"})`);
    return { ok: false as const, message: "문의·거래 제안을 전달하지 못했습니다." };
  }

  const sellerId = post.seller_id as string;
  const postTitle = String(post.title ?? "직거래 물품").slice(0, 40);
  const inquiryId = inserted.id as string;

  after(async () => {
    try {
      const offerSummary =
        offerPrice !== null
          ? offerPrice === 0
            ? " · 나눔 희망"
            : ` · 제안 ${formatWon(offerPrice)}원`
          : "";
      await sendPushToProfile(sellerId, {
        title: "직거래 새 문의·거래 제안",
        body: `[${postTitle}] ${buyerLabel}${offerSummary}\n${message.slice(0, 60)}`,
        url: `/market-direct/${input.postId}`,
        tag: `direct-trade-inquiry-${inquiryId}`,
      });
    } catch (pushErr) {
      console.error("[direct-trade] 문의 푸시 알림 오류:", pushErr);
    }
  });

  revalidatePath(`/market-direct/${input.postId}`);
  return { ok: true as const, id: inquiryId };
}

export async function deleteDirectTradeInquiry(input: { inquiryId: string; postId: string }) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }
  if (!UUID_RE.test(input.inquiryId) || !UUID_RE.test(input.postId)) {
    return { ok: false as const, message: "삭제할 문의 정보가 올바르지 않습니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("direct_trade_inquiries")
    .delete()
    .eq("id", input.inquiryId);

  if (error) {
    console.error(`[direct-trade] 문의 삭제 실패 (${error.message})`);
    return { ok: false as const, message: "문의를 삭제하지 못했습니다." };
  }

  revalidatePath(`/market-direct/${input.postId}`);
  return { ok: true as const };
}
