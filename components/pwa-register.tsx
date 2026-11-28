"use client";

import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // 인앱 브라우저에서는 설치가 막혀 있을 수 있습니다.
    });
  }, []);
  return null;
}
