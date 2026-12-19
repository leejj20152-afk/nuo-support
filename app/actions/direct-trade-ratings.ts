"use server";

import { revalidatePath } from "next/cache";
import { DIRECT_TRADE_RATING_COMMENT_MAX } from "@/lib/direct-trade";
import {
  isDirectTradeRatingsTableMissing,
  loadApprovedBuyerProfile,
  searchApprovedDirectTradeBuyers,
} from "@/lib/direct-trade-ratings-data";
import { displayLabel, subjectParticle } from "@/lib/format";
import { isServiceApproved } from "@/lib/member-access";
import { sendPushToProfile } from "@/lib/push";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function searchDirectTradeBuyerCandidates(input: {
  postId: string;
  query: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다.", items: [] };
  }
  if (!session.profile.is_admin && !isServiceApproved(session.profile)) {
    return { ok: false as const, message: "승인된 회원만 검색할 수 있습니다.", items: [] };
  }
  if (!UUID_RE.test(input.postId)) {
    return { ok: false as const, message: "게시글을 찾지 못했습니다.", items: [] };
  }

  const admin = createAdminClient();
  const checkClient = admin ?? (await createClient());
  const { data: post } = await checkClient
    .from("direct_trade_posts")
    .select("id, seller_id")
    .eq("id", input.postId)
    .maybeSingle();

  if (!post) {
    return { ok: false as const, message: "게시글을 찾지 못했습니다.", items: [] };
  }
  if (post.seller_id !== session.user.id && !session.profile.is_admin) {
    return { ok: false as const, message: "판매자 본인 또는 관리자만 검색할 수 있습니다.", items: [] };
  }

  const items = await searchApprovedDirectTradeBuyers({
    query: input.query,
    excludeIds: [session.user.id, post.seller_id],
  });
  return { ok: true as const, items };
}

export async function submitDirectTradeRating(input: {
  postId: string;
  score: number;
  comment?: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 승인 회원만 평가할 수 있습니다." };
  }
  if (!isServiceApproved(session.profile) && !session.profile.is_admin) {
    return { ok: false as const, message: "승인된 정상 회원만 평가할 수 있습니다." };
  }
  if (!UUID_RE.test(input.postId)) {
    return { ok: false as const, message: "평가할 게시글을 찾지 못했습니다." };
  }

  const score = Math.trunc(Number(input.score));
  if (!Number.isFinite(score) || score < 1 || score > 10) {
    return { ok: false as const, message: "평점은 1점부터 10점까지 선택할 수 있습니다." };
  }

  const comment = (input.comment ?? "").replace(/\s+/g, " ").trim();
  if (comment.length > DIRECT_TRADE_RATING_COMMENT_MAX) {
    return {
      ok: false as const,
      message: `한줄평은 최대 ${DIRECT_TRADE_RATING_COMMENT_MAX}자까지 입력할 수 있습니다.`,
    };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const checkClient = admin ?? supabase;
  const { data: post, error: postError } = await checkClient
    .from("direct_trade_posts")
    .select("id, seller_id, buyer_id, title, status")
    .eq("id", input.postId)
    .maybeSingle();

  if (postError || !post) {
    return { ok: false as const, message: "평가할 게시글을 찾지 못했습니다." };
  }
  if (post.status !== "sold") {
    return { ok: false as const, message: "거래완료된 게시글만 평가할 수 있습니다." };
  }
  if (!post.buyer_id || post.buyer_id !== session.user.id) {
    return { ok: false as const, message: "지정된 구매 회원만 평점을 남길 수 있습니다." };
  }
  if (post.seller_id === session.user.id) {
    return { ok: false as const, message: "본인 거래는 평가할 수 없습니다." };
  }

  const buyer = await loadApprovedBuyerProfile(session.user.id);
  if (!buyer && !session.profile.is_admin) {
    return { ok: false as const, message: "승인된 정상 회원만 평가할 수 있습니다." };
  }

  const { error } = await supabase.from("direct_trade_ratings").insert({
    post_id: post.id,
    seller_id: post.seller_id,
    buyer_id: session.user.id,
    score,
    comment: comment || null,
    is_auto_rated: false,
    post_title_snapshot: post.title,
  });

  if (error) {
    if (error.code === "23505") {
      return { ok: false as const, message: "이미 평점을 남긴 거래입니다." };
    }
    if (isDirectTradeRatingsTableMissing(error.message, error.code)) {
      return { ok: false as const, message: "직거래 평점 기능이 아직 준비되지 않았습니다." };
    }
    console.error(`[direct-trade] 평점 저장 실패 (${error.message})`);
    return { ok: false as const, message: "평점을 저장하지 못했습니다." };
  }

  const buyerLabel = displayLabel(
    session.profile.member_type,
    session.profile.company_name,
    session.profile.contact_name,
  );
  try {
    await sendPushToProfile(post.seller_id, {
      title: "직거래 평점 안내",
      body: `${buyerLabel}${subjectParticle(buyerLabel)} 직거래 평점을 부여했습니다.`,
      url: `/market-direct/${post.id}`,
      tag: `direct-trade-rating-${post.id}`,
    });
  } catch (err) {
    console.error("[direct-trade] 평점 푸시 실패:", err);
  }

  revalidatePath("/market-direct");
  revalidatePath(`/market-direct/${post.id}`);
  return { ok: true as const, score, message: "직거래 평점을 저장했습니다." };
}
