import "server-only";

import webpush from "web-push";
import { appBaseUrl } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type PushPayload = {
  title: string;
  body: string;
  /** 알림 클릭 시 이동할 같은 사이트 경로. 반드시 `/` 로 시작해야 하며 아니면 `/` 로 대체됩니다. */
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

/**
 * 여러 회원에게 같은 알림을 보낸 결과 집계. 수신 대상이 0명이어도 예외 없이 mode "empty" 로 끝납니다.
 */
export type PushBroadcastResult = {
  mode: "sent" | "empty" | "no_subscription" | "not_configured" | "failed";
  /** 중복 제거 후 수신 대상 회원 수 */
  targetCount: number;
  /** 같은 이벤트로 이미 발송되어 건너뛴 회원 수 */
  duplicateCount: number;
  /** 푸시 구독(알림 허용)이 없는 회원 수 */
  noSubscriptionCount: number;
  /** 기기 1대 이상으로 발송에 성공한 회원 수 */
  sentCount: number;
  /** 구독은 있었지만 모든 기기 발송에 실패한 회원 수 */
  failedCount: number;
  /** 발송에 성공한 기기 수 */
  deviceCount: number;
  /** 만료·무효로 정리(삭제)된 구독 수 */
  prunedCount: number;
};

const PRODUCTION_URL = "https://nuo.positkorea.co.kr";
const SUBSCRIPTION_QUERY_CHUNK = 100;
const SEND_CONCURRENCY = 20;
const DEDUPE_TTL_MS = 10 * 60 * 1000;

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

/** 클릭 이동 경로는 같은 사이트의 절대 경로만 허용합니다(`//host`, 외부 URL 차단). */
export function safePushUrl(url: string | undefined | null) {
  if (typeof url !== "string") return "/";
  const trimmed = url.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return "/";
  return trimmed;
}

type SubscriptionRow = { id: string; profile_id: string; endpoint: string; p256dh: string; auth: string };

type DeliveryOutcome = { sub: SubscriptionRow; delivered: boolean; expired: boolean };

function endpointHost(endpoint: string) {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "?";
  }
}

/** 구독 1건에 발송합니다. 어떤 오류도 밖으로 던지지 않고 결과로만 돌려줍니다. */
async function deliverToSubscription(sub: SubscriptionRow, body: string): Promise<DeliveryOutcome> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      body,
      { TTL: 60 * 60 * 24, urgency: "high", timeout: 10_000 },
    );
    return { sub, delivered: true, expired: false };
  } catch (err) {
    const statusCode = (err as { statusCode?: number }).statusCode;
    const host = endpointHost(sub.endpoint);
    // 404/410: 만료·해지된 구독. 401/403: 다른 VAPID 키로 만든 구독이라 더는 쓸 수 없습니다. 둘 다 정리하면
    // 해당 기기는 다음 접속 때 현재 키로 다시 구독됩니다.
    if (statusCode === 404 || statusCode === 410 || statusCode === 401 || statusCode === 403) {
      console.warn(`[push] 구독 정리 status=${statusCode} host=${host} profile=${sub.profile_id}`);
      return { sub, delivered: false, expired: true };
    }
    const message = err instanceof Error ? err.message.slice(0, 120) : "unknown";
    console.error(`[push] 발송 실패 status=${statusCode ?? "?"} host=${host} profile=${sub.profile_id} ${message}`);
    return { sub, delivered: false, expired: false };
  }
}

function buildBody(payload: PushPayload) {
  return JSON.stringify({
    icon: PUSH_NOTIFICATION_ICON,
    badge: PUSH_NOTIFICATION_BADGE,
    silent: false,
    ...payload,
    url: safePushUrl(payload.url),
  });
}

/** 만료 구독 삭제·마지막 사용 시각 갱신. 실패해도 발송 결과에는 영향이 없도록 예외를 삼킵니다. */
async function settleSubscriptions(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  outcomes: DeliveryOutcome[],
) {
  const expiredIds = outcomes.filter((o) => o.expired).map((o) => o.sub.id);
  const deliveredIds = outcomes.filter((o) => o.delivered).map((o) => o.sub.id);
  try {
    for (let i = 0; i < expiredIds.length; i += SUBSCRIPTION_QUERY_CHUNK) {
      await admin
        .from("push_subscriptions")
        .delete()
        .in("id", expiredIds.slice(i, i + SUBSCRIPTION_QUERY_CHUNK));
    }
    for (let i = 0; i < deliveredIds.length; i += SUBSCRIPTION_QUERY_CHUNK) {
      await admin
        .from("push_subscriptions")
        .update({ last_used_at: new Date().toISOString() })
        .in("id", deliveredIds.slice(i, i + SUBSCRIPTION_QUERY_CHUNK));
    }
  } catch (err) {
    console.error("[push] 구독 상태 정리 중 오류:", err instanceof Error ? err.message : err);
  }
  return expiredIds.length;
}

/** 동시 실행 수를 제한하며 모든 작업을 끝까지 수행합니다(작업 함수는 던지지 않아야 합니다). */
async function runPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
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
    .select("id, profile_id, endpoint, p256dh, auth")
    .eq("profile_id", profileId);
  if (error) {
    console.error(`[push] 구독 조회 실패 (${error.message}) profile=${profileId}`);
    return { mode: "failed", sentCount: 0 };
  }
  if (!subs || subs.length === 0) return { mode: "no_subscription", sentCount: 0 };

  const body = buildBody(payload);
  const outcomes = await Promise.all((subs as SubscriptionRow[]).map((sub) => deliverToSubscription(sub, body)));
  await settleSubscriptions(admin, outcomes);
  const delivered = outcomes.filter((o) => o.delivered).length;
  return { mode: delivered > 0 ? "sent" : "failed", sentCount: delivered };
}

// 같은 이벤트(예: 같은 의뢰의 신규 알림)가 재시도·중복 호출로 여러 번 들어와도 같은 회원에게 다시 보내지 않기 위한
// 서버 인스턴스 단위 보호 장치입니다. 기기 쪽은 payload.tag 로 같은 알림이 하나로 합쳐집니다.
const recentDeliveries = new Map<string, number>();

function pruneRecentDeliveries(now: number) {
  if (recentDeliveries.size < 2000) return;
  for (const [key, at] of recentDeliveries) {
    if (now - at > DEDUPE_TTL_MS) recentDeliveries.delete(key);
  }
}

function emptyBroadcast(mode: PushBroadcastResult["mode"], targetCount = 0): PushBroadcastResult {
  return {
    mode,
    targetCount,
    duplicateCount: 0,
    noSubscriptionCount: 0,
    sentCount: 0,
    failedCount: 0,
    deviceCount: 0,
    prunedCount: 0,
  };
}

/**
 * 여러 회원에게 같은 푸시를 인원 제한 없이 보냅니다.
 * - 수신 대상 0명: 예외 없이 mode "empty" 로 종료
 * - 구독 조회는 묶음 단위, 발송은 동시 실행 수를 제한해 수행
 * - 기기별로 오류를 격리해 일부 실패가 다른 수신자 발송을 막지 않음(절대 throw 하지 않음)
 * - 404/410/401/403 구독은 DB에서 정리
 * - dedupeKey 가 있으면 같은 key+회원 조합은 10분 안에 다시 보내지 않음
 */
export async function sendPushToProfiles(
  profileIds: string[],
  payload: PushPayload,
  options: { dedupeKey?: string; logLabel?: string } = {},
): Promise<PushBroadcastResult> {
  const label = options.logLabel ?? "broadcast";
  try {
    const uniqueIds = [...new Set(profileIds.filter((id) => typeof id === "string" && id.length > 0))];
    if (uniqueIds.length === 0) return emptyBroadcast("empty");

    if (!ensureVapid()) {
      console.error(`[push:${label}] VAPID 키가 없거나 올바르지 않아 푸시를 보내지 못했습니다. 대상=${uniqueIds.length}명`);
      return emptyBroadcast("not_configured", uniqueIds.length);
    }
    const admin = createAdminClient();
    if (!admin) {
      console.error(`[push:${label}] SUPABASE_SERVICE_ROLE_KEY 가 없어 푸시 구독을 조회하지 못했습니다.`);
      return emptyBroadcast("not_configured", uniqueIds.length);
    }

    const now = Date.now();
    pruneRecentDeliveries(now);
    let duplicateCount = 0;
    const claimedKeys: string[] = [];
    const targets = options.dedupeKey
      ? uniqueIds.filter((id) => {
          const key = `${options.dedupeKey}:${id}`;
          const at = recentDeliveries.get(key);
          if (at !== undefined && now - at < DEDUPE_TTL_MS) {
            duplicateCount += 1;
            return false;
          }
          recentDeliveries.set(key, now);
          claimedKeys.push(key);
          return true;
        })
      : uniqueIds;
    if (targets.length === 0) {
      return { ...emptyBroadcast("empty", uniqueIds.length), duplicateCount };
    }

    const subs: SubscriptionRow[] = [];
    for (let i = 0; i < targets.length; i += SUBSCRIPTION_QUERY_CHUNK) {
      const chunk = targets.slice(i, i + SUBSCRIPTION_QUERY_CHUNK);
      const { data, error } = await admin
        .from("push_subscriptions")
        .select("id, profile_id, endpoint, p256dh, auth")
        .in("profile_id", chunk);
      if (error) {
        console.error(`[push:${label}] 구독 조회 실패 (${error.message})`);
        // 조회에 실패한 묶음은 재시도할 수 있도록 중복 방지 표시를 되돌립니다.
        for (const id of chunk) recentDeliveries.delete(`${options.dedupeKey}:${id}`);
        continue;
      }
      subs.push(...((data ?? []) as SubscriptionRow[]));
    }

    const subscribedIds = new Set(subs.map((sub) => sub.profile_id));
    const noSubscriptionCount = targets.filter((id) => !subscribedIds.has(id)).length;
    if (subs.length === 0) {
      return {
        ...emptyBroadcast("no_subscription", uniqueIds.length),
        duplicateCount,
        noSubscriptionCount,
      };
    }

    const body = buildBody(payload);
    const outcomes = await runPool(subs, SEND_CONCURRENCY, (sub) => deliverToSubscription(sub, body));
    const prunedCount = await settleSubscriptions(admin, outcomes);

    const deliveredProfiles = new Set(outcomes.filter((o) => o.delivered).map((o) => o.sub.profile_id));
    for (const id of subscribedIds) {
      // 한 기기도 받지 못한 회원은 나중에 다시 시도할 수 있게 중복 방지 표시를 해제합니다.
      if (!deliveredProfiles.has(id) && options.dedupeKey) recentDeliveries.delete(`${options.dedupeKey}:${id}`);
    }
    const sentCount = deliveredProfiles.size;
    const failedCount = subscribedIds.size - sentCount;
    const deviceCount = outcomes.filter((o) => o.delivered).length;

    console.info(
      `[push:${label}] 대상=${uniqueIds.length} 발송회원=${sentCount} 알림미설정=${noSubscriptionCount} 실패=${failedCount} 중복제외=${duplicateCount} 정리=${prunedCount}`,
    );
    return {
      mode: sentCount > 0 ? "sent" : "failed",
      targetCount: uniqueIds.length,
      duplicateCount,
      noSubscriptionCount,
      sentCount,
      failedCount,
      deviceCount,
      prunedCount,
    };
  } catch (err) {
    console.error(`[push:${label}] 일괄 발송 중 예기치 않은 오류:`, err instanceof Error ? err.message : err);
    return emptyBroadcast("failed", profileIds.length);
  }
}
