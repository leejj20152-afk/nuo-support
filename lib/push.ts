import "server-only";

import webpush from "web-push";
import { appBaseUrl } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag?: string;
  icon?: string;
  badge?: string;
  silent?: boolean;
};

export const PUSH_NOTIFICATION_ICON = "/icons/notification-icon-192.png";
export const PUSH_NOTIFICATION_BADGE = "/icons/notification-badge-96.png";

export type PushSendResult = {
  mode: "sent" | "no_subscription" | "not_configured" | "failed";
  sentCount: number;
};

const PRODUCTION_URL = "https://nuo.positkorea.co.kr";

let vapidReady: boolean | null = null;

export function getVapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY?.trim() ?? "";
}

function ensureVapid() {
  if (vapidReady !== null) return vapidReady;
  const publicKey = getVapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  if (!publicKey || !privateKey) {
    vapidReady = false;
    return vapidReady;
  }
  // subject 는 https: 또는 mailto: 이어야 합니다. 잘못된 값이면 다음 후보로 넘어가 푸시 전체가 막히지 않게 합니다.
  const candidates = [process.env.VAPID_SUBJECT?.trim(), appBaseUrl(), PRODUCTION_URL].filter(
    (value): value is string => Boolean(value),
  );
  for (const subject of candidates) {
    if (/^https?:\/\/localhost(?::|\/|$)/i.test(subject)) continue;
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidReady = true;
      return vapidReady;
    } catch {
      // 값은 로그에 남기지 않고 다음 후보를 시도합니다.
    }
  }
  console.error("[push] VAPID 설정 오류: VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY 또는 VAPID_SUBJECT 형식을 확인해 주세요.");
  vapidReady = false;
  return vapidReady;
}

/**
 * 회원이 등록한 모든 기기로 웹 푸시를 보냅니다. 만료(404/410)된 구독은 즉시 정리합니다.
 */
export async function sendPushToProfile(profileId: string, payload: PushPayload): Promise<PushSendResult> {
  if (!ensureVapid()) {
    console.error(`[push] VAPID 키가 없거나 올바르지 않아 푸시를 보내지 못했습니다. profile=${profileId} title=${payload.title}`);
    return { mode: "not_configured", sentCount: 0 };
  }
  const admin = createAdminClient();
  if (!admin) {
    console.error(`[push] SUPABASE_SERVICE_ROLE_KEY 가 없어 푸시 구독을 조회하지 못했습니다. profile=${profileId}`);
    return { mode: "not_configured", sentCount: 0 };
  }

  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("profile_id", profileId);
  if (error) {
    console.error(`[push] 구독 조회 실패 (${error.message}) profile=${profileId}`);
    return { mode: "failed", sentCount: 0 };
  }
  if (!subs || subs.length === 0) return { mode: "no_subscription", sentCount: 0 };

  const body = JSON.stringify({
    icon: PUSH_NOTIFICATION_ICON,
    badge: PUSH_NOTIFICATION_BADGE,
    silent: false,
    ...payload,
  });
  const expiredIds: string[] = [];
  const deliveredIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { TTL: 60 * 60 * 24, urgency: "high", timeout: 10_000 },
        );
        deliveredIds.push(sub.id);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        const host = (() => {
          try {
            return new URL(sub.endpoint).hostname;
          } catch {
            return "?";
          }
        })();
        // 404/410: 만료·해지된 구독. 401/403: 다른 VAPID 키로 만든 구독이라 더는 쓸 수 없습니다. 둘 다 정리하면
        // 해당 기기는 다음 접속 때 현재 키로 다시 구독됩니다.
        if (statusCode === 404 || statusCode === 410 || statusCode === 401 || statusCode === 403) {
          expiredIds.push(sub.id);
          console.warn(`[push] 구독 정리 status=${statusCode} host=${host} profile=${profileId}`);
        } else {
          const message = err instanceof Error ? err.message.slice(0, 120) : "unknown";
          console.error(`[push] 발송 실패 status=${statusCode ?? "?"} host=${host} profile=${profileId} ${message}`);
        }
      }
    }),
  );

  if (expiredIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", expiredIds);
  }
  if (deliveredIds.length > 0) {
    await admin
      .from("push_subscriptions")
      .update({ last_used_at: new Date().toISOString() })
      .in("id", deliveredIds);
  }

  return { mode: deliveredIds.length > 0 ? "sent" : "failed", sentCount: deliveredIds.length };
}
