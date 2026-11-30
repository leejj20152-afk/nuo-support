export type PushSupport = "supported" | "unsupported" | "ios_needs_install";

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

export async function enablePush(): Promise<{ ok: boolean; message: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, message: "브라우저 알림 권한이 허용되지 않았습니다. 브라우저 설정에서 알림을 허용해 주세요." };
  }

  const keyRes = await fetch("/api/push/subscribe", { cache: "no-store" });
  const { publicKey } = (await keyRes.json()) as { publicKey?: string };
  if (!publicKey) return { ok: false, message: "푸시 알림 서버 설정이 준비되지 않았습니다." };

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));

  if (!(await saveSubscription(subscription))) {
    return { ok: false, message: "푸시 알림 등록에 실패했습니다. 잠시 후 다시 시도해 주세요." };
  }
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
  const subscription = await getExistingSubscription();
  if (subscription) await saveSubscription(subscription);
}
