import { NextResponse } from "next/server";
import { isAuthorizedCronOrAdmin } from "@/lib/cron-auth";
import { sendCompletionOverdueReminders } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * 작업완료 미입력 2시간 간격 독촉 푸시 전용 엔드포인트 (/api/cron/completion-reminders).
 * 진행 중(matched)이면서 미완료(completed_at IS NULL)인 의뢰 중 기준 시각 및 마지막 발송 시각으로부터
 * 2시간 이상 지난 건만 선점해 작업자에게 완료 처리를 독촉합니다.
 */
async function handle(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ ok: false, message: "권한이 없습니다." }, { status: 403 });
  }

  const result = await sendCompletionOverdueReminders();
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}

export const GET = handle;
export const POST = handle;
