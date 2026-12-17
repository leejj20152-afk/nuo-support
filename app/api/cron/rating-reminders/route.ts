import { NextResponse } from "next/server";
import { isAuthorizedCronOrAdmin } from "@/lib/cron-auth";
import { sendRatingOpenReminders } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * 작업완료 버튼 클릭 시점으로부터 24시간 경과 후 의뢰자 별점 채점 독촉 푸시 엔드포인트 (/api/cron/rating-reminders).
 * CRON_SECRET(Bearer 또는 x-cron-secret) 또는 관리자 세션으로 실행할 수 있습니다.
 */
async function handle(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ ok: false, message: "권한이 없습니다." }, { status: 403 });
  }

  const result = await sendRatingOpenReminders();
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}

export const GET = handle;
export const POST = handle;
