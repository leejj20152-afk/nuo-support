const NOTIFICATION_ICON = "/icons/notification-icon-192.png";
const NOTIFICATION_BADGE = "/icons/notification-badge-96.png";

// 알림 클릭 이동 경로는 같은 사이트 주소만 허용합니다(외부·잘못된 주소는 홈으로 대체).
function safeTarget(url) {
  const home = new URL("/", self.location.origin).href;
  try {
    const parsed = new URL(typeof url === "string" && url ? url : "/", self.location.origin);
    return parsed.origin === self.location.origin ? parsed.href : home;
  } catch {
    return home;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // 설치 가능 조건용 핸들러. 네트워크 요청은 가로채지 않습니다.
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }

  const title = data.title || "누오서포트";
  const silent = data.silent === true;
  const showing = self.registration.showNotification(title, {
    body: data.body || "",
    icon: data.icon || NOTIFICATION_ICON,
    badge: data.badge || NOTIFICATION_BADGE,
    tag: data.tag || undefined,
    // 같은 tag로 교체될 때도 기기 알림음·진동이 다시 울리도록 합니다.
    renotify: Boolean(data.tag) && !silent,
    silent,
    vibrate: silent ? undefined : [200, 100, 200],
    timestamp: Date.now(),
    data: { url: data.url || "/" },
  });

  // 앱이 화면에 떠 있으면 OS 알림음이 생략되는 기기가 있어 페이지에서 직접 알림음을 재생합니다.
  const chime = silent
    ? Promise.resolve()
    : self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          if (client.visibilityState === "visible") {
            client.postMessage({ type: "nuo-push", title, body: data.body || "", url: data.url || "/" });
          }
        }
      });

  event.waitUntil(Promise.all([showing, chime.catch(() => undefined)]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safeTarget(event.notification.data?.url);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url === target && "focus" in client) return client.focus();
      }
      for (const client of clients) {
        if ("navigate" in client && "focus" in client) {
          return client.navigate(target).then((c) => (c ? c.focus() : undefined));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
