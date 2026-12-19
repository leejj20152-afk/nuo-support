import { NextResponse } from "next/server";
import { purgeExpiredDirectTradePosts } from "@/lib/direct-trade-data";
import { sendDirectTradeRatingReminders } from "@/lib/direct-trade-rating-jobs";
import {
  JOB_ACTIVE_DAYS_BEFORE_ARCHIVE,
  JOB_DISPUTE_RETENTION_YEARS,
} from "@/lib/retention";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 분쟁 증빙 경량 아카이브 및 직거래 거래완료(7일 경과) 자동 평점·순차 영구 삭제 엔드포인트.
 * - 관리자 세션 또는 CRON_SECRET Bearer 토큰으로만 실행할 수 있습니다.
 */
export async function POST(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  const hasValidCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!hasValidCron) {
    const session = await getSessionContext({ includeRegions: false });
    if (!session.user || !session.profile?.is_admin) {
      return NextResponse.json({ ok: false, message: "관리자 권한이 필요합니다." }, { status: 403 });
    }
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: "서버 설정이 필요합니다." }, { status: 503 });
  }

  const [{ data, error }, directTradeRatingReminders, directTrade] = await Promise.all([
    admin.rpc("maintain_job_retention", {
      p_archive_after_days: JOB_ACTIVE_DAYS_BEFORE_ARCHIVE,
      p_retain_years: JOB_DISPUTE_RETENTION_YEARS,
      p_batch_limit: 500,
    }),
    sendDirectTradeRatingReminders({ batchLimit: 100 }),
    purgeExpiredDirectTradePosts({ batchLimit: 100 }),
  ]);

  if (error) {
    return NextResponse.json(
      {
        ok: false,
        message: "보관 정책 정리 RPC 실행에 실패했습니다. supabase/migrate-job-list-retention.sql 적용 여부를 확인해 주세요.",
        directTradeRatingReminders,
        directTrade,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, result: data, directTradeRatingReminders, directTrade });
}
