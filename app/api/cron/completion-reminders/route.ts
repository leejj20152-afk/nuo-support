import { NextResponse } from "next/server";
import { checkCompletionReminderWindowKst } from "@/lib/completion-reminder-schedule";
import { isAuthorizedCronOrAdmin } from "@/lib/cron-auth";
import { sendCompletionOverdueReminders } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * 작업완료 미입력 독촉 푸시 전용 엔드포인트 (/api/cron/completion-reminders).
 * 진행 중(matched)이면서 미완료(completed_at IS NULL)인 의뢰 중 예정 일시(visit_at) + 1시간 경과 시 최초 독촉,
 * 이후 2시간 간격으로 반복 발송하며, KST 21:00 이상 ~ 익일 09:00 미만 야간 시간대에는 발송을 스킵합니다.
 */
async function handle(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ ok: false, message: "권한이 없습니다." }, { status: 403 });
  }

  const completionWindow = checkCompletionReminderWindowKst();
  const result = await sendCompletionOverdueReminders();
  return NextResponse.json({ ...result, completionWindow }, { status: result.ok ? 200 : 500 });
}

export const GET = handle;
export const POST = handle;
