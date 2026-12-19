"use server";

import { revalidatePath } from "next/cache";
import { DIRECT_TRADE_INTEREST_NOTE_MAX } from "@/lib/direct-trade-interests";
import { isDirectTradeInterestsTableMissing } from "@/lib/direct-trade-interests-data";
import { displayLabel } from "@/lib/format";
import { isDirectTradeSellerVisible, isServiceApproved } from "@/lib/member-access";
import { sendPushToProfile } from "@/lib/push";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;

function clipNote(note: string, max = 40) {
  const trimmed = note.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

export async function applyDirectTradeInterest(input: { postId: string; note?: string }) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 승인 회원만 구매희망을 신청할 수 있습니다." };
  }

  const approved = isServiceApproved(session.profile);
  if (!approved) {
    return { ok: false as const, message: "승인된 정상 회원만 구매희망을 신청할 수 있습니다." };
  }
  if (!UUID_RE.test(input.postId)) {
    return { ok: false as const, message: "신청할 게시글을 찾지 못했습니다." };
  }

  const note = (input.note ?? "").replace(/\s+/g, " ").trim();
  if (note.length > DIRECT_TRADE_INTEREST_NOTE_MAX) {
    return {
      ok: false as const,
      message: `메모는 최대 ${DIRECT_TRADE_INTEREST_NOTE_MAX}자까지 입력할 수 있습니다.`,
    };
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
    return { ok: false as const, message: "신청할 게시글을 찾지 못했습니다." };
  }
  if (admin) {
    const { data: seller } = await admin
      .from("profiles")
      .select("status, is_admin, withdrawn_at, suspended_at")
      .eq("id", post.seller_id)
      .maybeSingle();
    if (
      !isDirectTradeSellerVisible(
        (seller ?? null) as {
          status?: string | null;
          is_admin?: boolean | null;
          withdrawn_at?: string | null;
          suspended_at?: string | null;
        } | null,
      )
    ) {
      return { ok: false as const, message: "신청할 게시글을 찾지 못했습니다." };
    }
  }
  if (post.seller_id === session.user.id) {
    return { ok: false as const, message: "본인 게시글에는 구매희망을 신청할 수 없습니다." };
  }
  if (post.status !== "selling") {
    return { ok: false as const, message: "판매중인 물품에만 구매희망을 신청할 수 있습니다." };
  }

  const { error: insertError } = await supabase.from("direct_trade_interests").insert({
    post_id: input.postId,
    buyer_id: session.user.id,
    note: note || null,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return { ok: false as const, message: "이미 구매희망을 신청한 물품입니다." };
    }
    if (isDirectTradeInterestsTableMissing(insertError.message, insertError.code)) {
      return {
        ok: false as const,
        message: "구매희망 기능이 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.",
      };
    }
    console.error(`[direct-trade] 구매희망 신청 실패 (${insertError.message})`);
    return { ok: false as const, message: "구매희망을 신청하지 못했습니다." };
  }

  const buyerLabel = displayLabel(
    session.profile.member_type,
    session.profile.company_name,
    session.profile.contact_name,
  );
  const pushBody = note
    ? `[직거래 구매희망] ${buyerLabel}님이 '${post.title}' 구매를 희망합니다. (${clipNote(note)})`
    : `[직거래 구매희망] ${buyerLabel}님이 '${post.title}' 구매를 희망합니다.`;

  try {
    await sendPushToProfile(post.seller_id, {
      title: pushBody,
      body: pushBody,
      url: `/market-direct/${post.id}#buyer-interests`,
      tag: `direct-trade-interest-${post.id}-${session.user.id}`,
    });
  } catch (err) {
    console.error("[direct-trade] 구매희망 푸시 발송 실패:", err);
  }

  revalidatePath("/market-direct");
  revalidatePath(`/market-direct/${input.postId}`);
  return { ok: true as const };
}

export async function cancelDirectTradeInterest(postId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }
  if (!UUID_RE.test(postId)) {
    return { ok: false as const, message: "취소할 신청을 찾지 못했습니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("direct_trade_interests")
    .delete()
    .eq("post_id", postId)
    .eq("buyer_id", session.user.id);

  if (error) {
    console.error(`[direct-trade] 구매희망 취소 실패 (${error.message})`);
    return { ok: false as const, message: "구매희망 신청을 취소하지 못했습니다." };
  }

  revalidatePath("/market-direct");
  revalidatePath(`/market-direct/${postId}`);
  return { ok: true as const };
}
