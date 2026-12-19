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
import { isServiceApproved } from "@/lib/member-access";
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
  if (!isAdmin && !isServiceApproved(session.profile)) {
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
