import "server-only";

import { DIRECT_TRADE_RATING_REMINDER_DAYS, DIRECT_TRADE_SOLD_RETENTION_DAYS } from "@/lib/direct-trade";
import { isDirectTradeRatingsTableMissing } from "@/lib/direct-trade-ratings-data";
import { checkCompletionReminderWindowKst } from "@/lib/completion-reminder-schedule";
import { isDirectTradeSellerVisible } from "@/lib/member-access";
import { sendPushToProfile } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function sendDirectTradeRatingReminders(options?: { batchLimit?: number }) {
  const windowStatus = checkCompletionReminderWindowKst();
  if (!windowStatus.allowed) {
    return {
      ok: true as const,
      skipped: true as const,
      skipReason: windowStatus.reason,
      claimed: 0,
      sent: 0,
    };
  }

  const admin = createAdminClient();
  if (!admin) {
    return { ok: false as const, message: "서버 설정이 필요합니다.", claimed: 0, sent: 0 };
  }

  const batchLimit = Math.min(Math.max(options?.batchLimit ?? 50, 1), 200);
  const nowMs = Date.now();
  const dueBeforeIso = new Date(nowMs - DIRECT_TRADE_RATING_REMINDER_DAYS * DAY_MS).toISOString();
  const expireAfterIso = new Date(nowMs - DIRECT_TRADE_SOLD_RETENTION_DAYS * DAY_MS).toISOString();

  const { data, error } = await admin
    .from("direct_trade_posts")
    .select("id, seller_id, buyer_id, title, completed_at, updated_at, rating_reminder_sent_at")
    .eq("status", "sold")
    .not("buyer_id", "is", null)
    .is("rating_reminder_sent_at", null)
    .or(`completed_at.lte.${dueBeforeIso},and(completed_at.is.null,updated_at.lte.${dueBeforeIso})`)
    .limit(batchLimit);

  if (error) {
    if (error.message.includes("direct_trade_posts") || error.code === "42P01") {
      return { ok: true as const, claimed: 0, sent: 0 };
    }
    console.error(`[direct-trade] 평점 리마인드 대상 조회 실패 (${error.message})`);
    return { ok: false as const, message: error.message, claimed: 0, sent: 0 };
  }

  const rows = (data ?? []) as Array<{
    id: string;
    seller_id: string;
    buyer_id: string | null;
    title: string;
    completed_at: string | null;
    updated_at: string | null;
    rating_reminder_sent_at: string | null;
  }>;

  let claimed = 0;
  let sent = 0;

  for (const row of rows) {
    if (!row.buyer_id || row.buyer_id === row.seller_id) continue;
    const completedIso = row.completed_at ?? row.updated_at;
    if (!completedIso) continue;
    const completedMs = Date.parse(completedIso);
    if (!Number.isFinite(completedMs)) continue;
    if (completedMs > Date.parse(dueBeforeIso) || completedMs <= Date.parse(expireAfterIso)) {
      continue;
    }

    const sellerRes = await admin
      .from("profiles")
      .select("status, is_admin, withdrawn_at, suspended_at")
      .eq("id", row.seller_id)
      .maybeSingle();
    if (
      !sellerRes.data ||
      !isDirectTradeSellerVisible(
        sellerRes.data as {
          status?: string | null;
          is_admin?: boolean | null;
          withdrawn_at?: string | null;
          suspended_at?: string | null;
        },
      )
    ) {
      continue;
    }

    const ratingRes = await admin
      .from("direct_trade_ratings")
      .select("id")
      .eq("post_id", row.id)
      .maybeSingle();
    if (ratingRes.error && !isDirectTradeRatingsTableMissing(ratingRes.error.message, ratingRes.error.code)) {
      console.error(`[direct-trade] 평점 리마인드 평가 조회 실패 (${ratingRes.error.message})`);
      continue;
    }
    if (ratingRes.data) continue;

    const claim = await admin
      .from("direct_trade_posts")
      .update({ rating_reminder_sent_at: new Date().toISOString() })
      .eq("id", row.id)
      .is("rating_reminder_sent_at", null)
      .select("id")
      .maybeSingle();
    if (claim.error || !claim.data) continue;
    claimed += 1;

    try {
      const push = await sendPushToProfile(row.buyer_id, {
        title: "직거래 평점 안내",
        body: `[직거래 평점 안내] '${row.title}' 거래 평점을 아직 남기지 않으셨습니다. 완료 후 7일 내 미입력 시 8점이 자동 부여됩니다.`,
        url: `/market-direct/${row.id}#direct-trade-rating`,
        tag: `direct-trade-rating-remind-${row.id}`,
      });
      if (push.mode === "sent") sent += 1;
    } catch (err) {
      console.error("[direct-trade] 평점 리마인드 푸시 실패:", err);
    }
  }

  return { ok: true as const, claimed, sent };
}
