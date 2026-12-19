import { NextResponse } from "next/server";
import { checkCompletionReminderWindowKst } from "@/lib/completion-reminder-schedule";
import { isAuthorizedCronOrAdmin } from "@/lib/cron-auth";
import { purgeExpiredDirectTradePosts } from "@/lib/direct-trade-data";
import { sendDirectTradeRatingReminders } from "@/lib/direct-trade-rating-jobs";
import {
  runScheduledPushReminders,
  sendCompletionOverdueReminders,
  sendRatingOpenReminders,
} from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * 통합 주기 실행 푸시 리마인더 스케줄러 엔드포인트 (/api/cron/reminders)
 * - type=completion: 예정 일시(visit_at) + 1시간 최초 발송 후 2시간 간격 작업자 완료 독촉 푸시 실행
 *   (Asia/Seoul 기준 21:00 이상 ~ 익일 09:00 미만 야간 스킵, 09:00 이후 20분 주기 크론에서 자동 재개)
 * - type=rating: 작업완료 버튼 클릭 24시간 경과 후 의뢰자 별점 채점 독촉 푸시만 실행
 *   (Asia/Seoul 기준 21:00 이상 ~ 익일 09:00 미만 야간 스킵, 최근 14일 이내 완료 건만 대상)
 * - 기본(미지정 또는 type=all): 두 리마인더 + 직거래 3일 미평가 리마인드 + 거래완료 7일 경과분 자동 평점·영구 삭제를 함께 실행
 *
 * 인증: CRON_SECRET(Bearer 또는 x-cron-secret 헤더) 또는 관리자 세션
 */
async function handle(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ ok: false, message: "권한이 없습니다." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type")?.trim().toLowerCase() ?? "all";
  const completionWindow = checkCompletionReminderWindowKst();

  if (type === "completion") {
    const completion = await sendCompletionOverdueReminders();
    return NextResponse.json(
      { ok: completion.ok, type: "completion", completionWindow, completion },
      { status: completion.ok ? 200 : 500 },
    );
  }

  if (type === "rating") {
    const rating = await sendRatingOpenReminders();
    return NextResponse.json(
      { ok: rating.ok, type: "rating", rating },
      { status: rating.ok ? 200 : 500 },
    );
  }

  const result = await runScheduledPushReminders();
  let directTradeRatingReminders: Awaited<ReturnType<typeof sendDirectTradeRatingReminders>> | null =
    null;
  let directTradeRetention: Awaited<ReturnType<typeof purgeExpiredDirectTradePosts>> | null = null;
  try {
    directTradeRatingReminders = await sendDirectTradeRatingReminders({ batchLimit: 50 });
  } catch (err) {
    console.error("[cron:reminders] 직거래 평점 리마인드 오류:", err);
  }
  try {
    directTradeRetention = await purgeExpiredDirectTradePosts({ batchLimit: 50 });
  } catch (err) {
    console.error("[cron:reminders] 직거래 만료 정리 오류:", err);
  }

  return NextResponse.json(
    { ...result, completionWindow, directTradeRatingReminders, directTradeRetention },
    { status: result.ok ? 200 : 500 },
  );
}

export const GET = handle;
export const POST = handle;
