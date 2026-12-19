"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isDirectTradeStatus } from "@/lib/direct-trade";
import {
  isDirectTradeTableMissing,
  isMissingCompletedAtColumn,
  removeDirectTradeStorageFiles,
} from "@/lib/direct-trade-data";
import {
  saveDirectTradePostRecord,
  type SaveDirectTradePayload,
} from "@/lib/direct-trade-mutations";
import { displayLabel, formatWon } from "@/lib/format";
import { sendPushToProfile } from "@/lib/push";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;

export type SaveDirectTradeInput = SaveDirectTradePayload;

export async function saveDirectTradePost(input: SaveDirectTradeInput) {
  const result = await saveDirectTradePostRecord(input);
  if (!result.ok) {
    return { ok: false as const, message: result.message };
  }
  return { ok: true as const, id: result.id };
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
