export type PushSupport = "supported" | "unsupported" | "ios_needs_install";

const PUSH_NOTIFICATION_ICON = "/icons/notification-icon-192.png";
const PUSH_NOTIFICATION_BADGE = "/icons/notification-badge-96.png";

/** 카카오톡·네이버·인스타그램 등 앱 안에서 열린 인앱 브라우저인지 확인합니다(서비스 워커·푸시가 막히는 환경). */
export function isInAppBrowser() {
  if (typeof navigator === "undefined") return false;
  return /KAKAOTALK|NAVER\(inapp|Line\/|FBAN|FBAV|Instagram|DaumApps|; wv\)/i.test(
    navigator.userAgent,
  );
}

export function detectPushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const hasApis = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (hasApis) return "supported";
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
  return isIos ? "ios_needs_install" : "unsupported";
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function saveSubscription(subscription: PushSubscription) {
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription.toJSON()),
  });
  return response.ok;
}

export async function getExistingSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array) {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((value, index) => value === b[index]);
}

/** 현재 서버 VAPID 공개키로 만든 구독을 돌려줍니다. 다른 키로 만든 옛 구독이면 해지하고 다시 구독합니다. */
async function subscribeWithCurrentKey(registration: ServiceWorkerRegistration, publicKey: string) {
  const key = urlBase64ToUint8Array(publicKey);
  const existing = await registration.pushManager.getSubscription();
  if (existing && sameKey(existing.options.applicationServerKey, key)) return existing;
  if (existing) await existing.unsubscribe().catch(() => undefined);
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key as BufferSource,
  });
}

async function fetchPublicKey() {
  try {
    const res = await fetch("/api/push/subscribe", { cache: "no-store" });
    const { publicKey } = (await res.json()) as { publicKey?: string };
    return publicKey ?? "";
  } catch {
    return "";
  }
}

export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, message: "브라우저 알림 권한이 허용되지 않았습니다. 브라우저 설정에서 알림을 허용해 주세요." };
  }

  const publicKey = await fetchPublicKey();
  if (!publicKey) return { ok: false, message: "푸시 알림 서버 설정이 준비되지 않았습니다." };

  await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const subscription = await subscribeWithCurrentKey(registration, publicKey);

  if (!(await saveSubscription(subscription))) {
    return { ok: false, message: "푸시 알림 등록에 실패했습니다. 잠시 후 다시 시도해 주세요." };
  }
  await registration
    .showNotification("누오서포트 알림이 켜졌습니다", {
      body: "새 의뢰·작업희망·매칭 소식을 이 기기로 알려 드립니다.",
      icon: PUSH_NOTIFICATION_ICON,
      badge: PUSH_NOTIFICATION_BADGE,
      tag: "nuo-push-enabled",
      silent: false,
      data: { url: "/me" },
    })
    .catch(() => undefined);
  return { ok: true, message: "이 기기에서 푸시 알림을 받습니다." };
}

export async function disablePush() {
  const subscription = await getExistingSubscription();
  if (!subscription) return;
  await fetch("/api/push/subscribe", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}

/** 이미 알림을 허용한 기기의 구독을 현재 로그인 계정에 다시 연결합니다. */
export async function syncExistingSubscription() {
  if (detectPushSupport() !== "supported" || Notification.permission !== "granted") return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return;
  const existing = await registration.pushManager.getSubscription();
  if (!existing) return;
  // 서버 키가 바뀌어 옛 구독이 무효가 된 기기는 권한이 이미 허용돼 있으므로 조용히 새 키로 다시 구독합니다.
  const publicKey = await fetchPublicKey();
  const subscription = publicKey ? await subscribeWithCurrentKey(registration, publicKey) : existing;
  await saveSubscription(subscription);
}
