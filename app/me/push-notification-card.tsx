"use client";

import { useEffect, useState, useTransition } from "react";
import {
  detectPushSupport,
  disablePush,
  enablePush,
  getExistingSubscription,
  type PushSupport,
} from "@/lib/push-client";

type PushState = "checking" | "on" | "off" | "denied" | PushSupport;

async function resolveInitialState(): Promise<PushState> {
  const support = detectPushSupport();
  if (support !== "supported") return support;
  if (Notification.permission === "denied") return "denied";
  try {
    const sub = await getExistingSubscription();
    return sub && Notification.permission === "granted" ? "on" : "off";
  } catch {
    return "off";
  }
}

export function PushNotificationCard({ description }: { description?: string } = {}) {
  const [state, setState] = useState<PushState>("checking");
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    resolveInitialState().then(setState);
  }, []);

  function handleToggle() {
    setFeedback(null);
    startTransition(async () => {
      try {
        if (state === "on") {
          await disablePush();
          setState("off");
          setFeedback({ tone: "ok", text: "이 기기의 푸시 알림을 해제했습니다." });
          return;
        }
        const result = await enablePush();
        if (!result.ok && Notification.permission === "denied") setState("denied");
        else setState(result.ok ? "on" : "off");
        setFeedback({ tone: result.ok ? "ok" : "error", text: result.message });
      } catch {
        setFeedback({ tone: "error", text: "푸시 알림 설정 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." });
      }
    });
  }

  const badge =
    state === "on"
      ? { text: "수신 중", className: "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]" }
      : { text: "미수신", className: "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]" };

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          푸시 알림
        </h3>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}>{badge.text}</span>
      </div>

      <p className="mt-2.5 text-xs leading-5 text-[#5c6d7e]">
        {description ??
          "내 의뢰에 작업희망자가 접수되거나 작업자가 작업을 완료하면 알림음과 함께 이 기기로 즉시 알려 드립니다. 기기(휴대폰·PC)마다 따로 켜 주세요."}
      </p>

      {state === "ios_needs_install" ? (
        <p className="mt-2.5 rounded-lg border border-[#e7d6aa] bg-[#fdfaf2] px-3 py-2 text-xs font-semibold text-[#946c0a]">
          iPhone은 Safari 공유 버튼 → &apos;홈 화면에 추가&apos;로 앱을 설치한 뒤, 설치한 앱에서 알림을 켤 수 있습니다.
        </p>
      ) : state === "unsupported" ? (
        <p className="mt-2.5 rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-3 py-2 text-xs font-semibold text-[#5c6d7e]">
          현재 브라우저는 푸시 알림을 지원하지 않습니다. Chrome·Safari 등 기본 브라우저에서 열어 주세요.
        </p>
      ) : state === "denied" ? (
        <p className="mt-2.5 rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2 text-xs font-semibold text-[#b42318]">
          알림 권한이 차단되어 있습니다. 브라우저(또는 휴대폰) 설정에서 이 사이트의 알림을 허용한 뒤 다시 시도해 주세요.
        </p>
      ) : (
        <button
          type="button"
          disabled={pending || state === "checking"}
          onClick={handleToggle}
          className={`mt-3 flex h-10 w-full items-center justify-center rounded-xl text-sm font-bold transition disabled:opacity-60 ${
            state === "on"
              ? "border border-[#dfe6ee] bg-white text-[#092044] active:bg-[#f8fafc]"
              : "bg-[#092044] text-white active:bg-[#123163]"
          }`}
        >
          {pending ? "처리중" : state === "on" ? "이 기기 알림 끄기" : "이 기기에서 알림 받기"}
        </button>
      )}

      {feedback ? (
        <p
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`mt-2.5 rounded-lg px-3 py-2 text-xs font-semibold ${
            feedback.tone === "ok"
              ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
              : "border border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}
    </section>
  );
}
