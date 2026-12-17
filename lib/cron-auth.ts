import "server-only";

import { timingSafeEqual } from "node:crypto";
import { getSessionContext } from "@/lib/session";

function safeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * 크론/스케줄러 엔드포인트 인증:
 * 1) Authorization: Bearer <CRON_SECRET>
 * 2) x-cron-secret: <CRON_SECRET>
 * 3) 로그인된 관리자(is_admin) 세션
 */
export async function isAuthorizedCronOrAdmin(request: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") ?? "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
    const headerToken = request.headers.get("x-cron-secret")?.trim() ?? "";
    if (safeSecretMatch(bearer, cronSecret) || safeSecretMatch(headerToken, cronSecret)) {
      return true;
    }
  }

  const session = await getSessionContext({ includeRegions: false });
  return Boolean(session.user && session.profile?.is_admin);
}
