"use client";

import { useEffect } from "react";
import { bindNotificationSoundUnlock, playNotificationChime } from "@/lib/notification-sound";
import { syncExistingSubscription } from "@/lib/push-client";

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    bindNotificationSoundUnlock();

    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === "nuo-push") void playNotificationChime();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        void registration.update().catch(() => undefined);
        return syncExistingSubscription();
      })
      .catch(() => {
        // 인앱 브라우저에서는 설치가 막혀 있을 수 있습니다.
      });

    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);
  return null;
}
