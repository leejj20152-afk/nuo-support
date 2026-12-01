import { NextResponse } from "next/server";
import { sendRatingOpenReminders } from "@/lib/notifications";
import { getSessionContext } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * 별점 평가 오픈 안내 푸시 발송 (Vercel Cron: 매일 12:00·18:00 KST).
 * Vercel Cron이 보내는 CRON_SECRET Bearer 토큰 또는 관리자 세션으로만 실행할 수 있습니다.
 */
async function handle(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  const hasValidCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!hasValidCron) {
    const session = await getSessionContext({ includeRegions: false });
    if (!session.user || !session.profile?.is_admin) {
      return NextResponse.json({ ok: false, message: "권한이 없습니다." }, { status: 403 });
    }
  }

  const result = await sendRatingOpenReminders();
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}

export const GET = handle;
export const POST = handle;
