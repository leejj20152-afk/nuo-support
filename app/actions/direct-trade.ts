"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { isDirectTradeStatus } from "@/lib/direct-trade";
import {
  isMissingCompletedAtColumn,
  removeDirectTradeStorageFiles,
} from "@/lib/direct-trade-data";
import {
  saveDirectTradePostRecord,
  type SaveDirectTradePayload,
} from "@/lib/direct-trade-mutations";
import { loadApprovedBuyerProfile } from "@/lib/direct-trade-ratings-data";
import { displayLabel } from "@/lib/format";
import { isServiceApproved } from "@/lib/member-access";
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

async function notifyBuyerTradeCompleted(options: {
  buyerId: string;
  sellerLabel: string;
  postId: string;
}) {
  try {
    await sendPushToProfile(options.buyerId, {
      title: "직거래 완료 안내",
      body: `${options.sellerLabel}과의 직거래가 완료되었습니다. 7일 내 미평가 시 8점이 자동 부여됩니다. 거래 사실이 다르면 신고해 주세요.`,
      url: `/market-direct/${options.postId}#direct-trade-rating`,
      tag: `direct-trade-sold-${options.postId}`,
    });
  } catch (err) {
    console.error("[direct-trade] 거래완료 구매자 푸시 실패:", err);
  }
}

export async function updateDirectTradeStatus(input: {
  postId: string;
  status: string;
  buyerId?: string | null;
}) {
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
    .select("id, seller_id, seller_label, status, buyer_id")
    .eq("id", input.postId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false as const, message: "게시글을 찾지 못했습니다." };
  }

  const isAdmin = session.profile.is_admin;
  if (existing.seller_id !== session.user.id && !isAdmin) {
    return { ok: false as const, message: "판매자 본인만 거래 상태를 변경할 수 있습니다." };
  }
  if (!isAdmin && !isServiceApproved(session.profile)) {
    return { ok: false as const, message: "승인된 회원만 상태를 변경할 수 있습니다." };
  }

  const nextBuyerId =
    input.status === "sold" && typeof input.buyerId === "string" && UUID_RE.test(input.buyerId)
      ? input.buyerId
      : null;
  if (nextBuyerId) {
    if (nextBuyerId === existing.seller_id) {
      return { ok: false as const, message: "판매자 본인은 구매 회원으로 지정할 수 없습니다." };
    }
    const buyer = await loadApprovedBuyerProfile(nextBuyerId);
    if (!buyer) {
      return { ok: false as const, message: "승인된 정상 회원만 구매 회원으로 지정할 수 있습니다." };
    }
  }

  const completedAt = input.status === "sold" ? new Date().toISOString() : null;
  const updatePayload: Record<string, unknown> = {
    status: input.status,
    completed_at: completedAt,
    buyer_id: input.status === "sold" ? nextBuyerId : null,
  };
  if (input.status !== "sold") {
    updatePayload.rating_reminder_sent_at = null;
  }

  let { error } = await supabase
    .from("direct_trade_posts")
    .update(updatePayload)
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

  if (input.status === "sold" && nextBuyerId) {
    const sellerLabel =
      (typeof existing.seller_label === "string" && existing.seller_label.trim()) ||
      displayLabel(
        session.profile.member_type,
        session.profile.company_name,
        session.profile.contact_name,
      );
    await notifyBuyerTradeCompleted({
      buyerId: nextBuyerId,
      sellerLabel,
      postId: input.postId,
    });
  }

  revalidatePath("/market-direct");
  revalidatePath(`/market-direct/${input.postId}`);
  return { ok: true as const };
}

export async function assignDirectTradeBuyer(input: { postId: string; buyerId: string }) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인이 필요합니다." };
  }
  if (!UUID_RE.test(input.postId) || !UUID_RE.test(input.buyerId)) {
    return { ok: false as const, message: "구매 회원 정보가 올바르지 않습니다." };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const checkClient = admin ?? supabase;
  const { data: existing, error: fetchError } = await checkClient
    .from("direct_trade_posts")
    .select("id, seller_id, seller_label, status, buyer_id")
    .eq("id", input.postId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false as const, message: "게시글을 찾지 못했습니다." };
  }

  const isAdmin = session.profile.is_admin;
  if (existing.seller_id !== session.user.id && !isAdmin) {
    return { ok: false as const, message: "판매자 본인 또는 관리자만 구매 회원을 지정할 수 있습니다." };
  }
  if (!isAdmin && !isServiceApproved(session.profile)) {
    return { ok: false as const, message: "승인된 회원만 구매 회원을 지정할 수 있습니다." };
  }
  if (existing.status !== "sold") {
    return { ok: false as const, message: "거래완료된 게시글에서만 구매 회원을 보완 지정할 수 있습니다." };
  }
  if (existing.buyer_id) {
    return { ok: false as const, message: "이미 구매 회원이 지정되어 있습니다." };
  }
  if (input.buyerId === existing.seller_id) {
    return { ok: false as const, message: "판매자 본인은 구매 회원으로 지정할 수 없습니다." };
  }

  const buyer = await loadApprovedBuyerProfile(input.buyerId);
  if (!buyer) {
    return { ok: false as const, message: "승인된 정상 회원만 구매 회원으로 지정할 수 있습니다." };
  }

  if (admin) {
    const { data: rating } = await admin
      .from("direct_trade_ratings")
      .select("id")
      .eq("post_id", input.postId)
      .maybeSingle();
    if (rating?.id) {
      return { ok: false as const, message: "이미 평가가 완료된 거래는 구매 회원을 바꿀 수 없습니다." };
    }
  }

  const writer = admin ?? supabase;
  const { error } = await writer
    .from("direct_trade_posts")
    .update({ buyer_id: input.buyerId })
    .eq("id", input.postId)
    .eq("status", "sold")
    .is("buyer_id", null);

  if (error) {
    console.error(`[direct-trade] 구매 회원 보완 지정 실패 (${error.message})`);
    return { ok: false as const, message: "구매 회원을 지정하지 못했습니다." };
  }

  const sellerLabel =
    (typeof existing.seller_label === "string" && existing.seller_label.trim()) || "판매자";
  await notifyBuyerTradeCompleted({
    buyerId: input.buyerId,
    sellerLabel,
    postId: input.postId,
  });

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
