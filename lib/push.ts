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
  const subject = process.env.VAPID_SUBJECT?.trim() || appBaseUrl();
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidReady = true;
  return vapidReady;
}

/**
 * 회원이 등록한 모든 기기로 웹 푸시를 보냅니다. 만료(404/410)된 구독은 즉시 정리합니다.
 */
export async function sendPushToProfile(profileId: string, payload: PushPayload): Promise<PushSendResult> {
  if (!ensureVapid()) {
    console.info(`[push:dry-run] VAPID 키 없음 profile=${profileId} title=${payload.title}`);
    return { mode: "not_configured", sentCount: 0 };
  }
  const admin = createAdminClient();
  if (!admin) return { mode: "not_configured", sentCount: 0 };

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
          { TTL: 60 * 60 * 24, urgency: "high" },
        );
        deliveredIds.push(sub.id);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        } else {
          console.error(`[push] 발송 실패 status=${statusCode ?? "?"} profile=${profileId}`);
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
