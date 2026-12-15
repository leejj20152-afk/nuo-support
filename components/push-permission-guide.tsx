"use client";

import { useSyncExternalStore } from "react";
import { isInAppBrowser } from "@/lib/push-client";

type GuideVariant = "full" | "compact";

const PLATFORM_GUIDES: { key: string; title: string; badge: string; steps: string[] }[] = [
  {
    key: "android",
    title: "Android",
    badge: "Chrome · Samsung Internet",
    steps: [
      "Chrome 또는 Samsung Internet에서 접속해 로그인한 뒤 '내 정보 > 푸시 알림 > 이 기기에서 알림 받기'를 누르고, 알림 권한 팝업에서 '허용'을 선택합니다.",
      "이미 '차단'했다면 브라우저 설정 > 사이트 설정 > 알림(또는 기기 설정 > 알림)에서 이 사이트의 알림을 허용으로 바꿉니다.",
      "홈 화면에 추가해 둔 앱이 있다면 기기 설정 > 앱 > 해당 앱 > 알림에서도 알림을 허용해 주세요.",
    ],
  },
  {
    key: "ios",
    title: "iPhone · iPad",
    badge: "Safari",
    steps: [
      "iOS는 앱을 홈 화면에 설치해야 푸시를 받을 수 있습니다. Safari에서 접속해 '공유 버튼 > 홈 화면에 추가'로 설치합니다.",
      "홈 화면에 생긴 앱을 열어 로그인한 뒤 '내 정보 > 푸시 알림 > 이 기기에서 알림 받기'를 누르고 '허용'을 선택합니다.",
      "알림이 오지 않으면 기기 설정 > 알림 > 해당 앱(누오서포트)에서 '알림 허용'이 켜져 있는지 확인하세요.",
    ],
  },
  {
    key: "inapp",
    title: "카카오톡 · 메신저 인앱 브라우저",
    badge: "기본 브라우저로 열기",
    steps: [
      "카카오톡 등 앱 안에서 열린 화면은 푸시 알림과 홈 화면 설치가 막혀 있을 수 있습니다.",
      "우측 상단 메뉴(⋮ 또는 공유) > '다른 브라우저로 열기'로 Chrome(Android) 또는 Safari(iPhone)에서 다시 열어 위 방법대로 진행해 주세요.",
    ],
  },
];

const subscribeNoop = () => () => {};

export function PushPermissionGuide({
  variant = "full",
  showAfterSignupNote = false,
}: {
  variant?: GuideVariant;
  /** 가입 화면처럼 아직 로그인 전인 곳에서 "가입 후 어디서 켜는지" 안내를 덧붙입니다. */
  showAfterSignupNote?: boolean;
}) {
  const inApp = useSyncExternalStore(subscribeNoop, isInAppBrowser, () => false);

  const compact = variant === "compact";

  return (
    <section
      aria-labelledby="push-permission-guide-title"
      className="rounded-2xl border border-[#e7d6aa] bg-[#fdfaf2] p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden
          className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#092044] text-sm text-[#e0b84a]"
        >
          🔔
        </span>
        <div className="min-w-0">
          <h3 id="push-permission-guide-title" className="text-sm font-extrabold leading-5 text-[#092044]">
            푸시 알림 허용을 꼭 켜 주세요
          </h3>
          <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
            새 의뢰·작업희망·매칭 등 <b className="text-[#092044]">의뢰 관련 알림은 모두 앱 푸시 알림</b>으로
            전달됩니다(무료). <b className="text-[#946c0a]">푸시 알림 허용이 꺼져 있으면 알림을 받을 수 없으니</b>{" "}
            기기마다 한 번씩 반드시 허용해 주세요.
          </p>
        </div>
      </div>

      {inApp ? (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2 text-xs font-semibold leading-5 text-[#b42318]"
        >
          지금은 카카오톡 등 인앱 브라우저로 보입니다. 이 화면에서는 알림 설정이 되지 않을 수 있으니 Chrome 또는
          Safari 같은 기본 브라우저로 열어 진행해 주세요.
        </p>
      ) : null}

      <div className="mt-3 space-y-2">
        {PLATFORM_GUIDES.map((guide) => (
          <details
            key={guide.key}
            open={!compact}
            className="group rounded-xl border border-[#eadfbf] bg-white/90 px-3 py-2.5"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-extrabold text-[#092044] [&::-webkit-details-marker]:hidden">
              <span>{guide.title}</span>
              <span className="flex items-center gap-1.5">
                <span className="rounded-full border border-[#e7d6aa] bg-[#fdfaf2] px-2 py-0.5 text-[10px] font-bold text-[#946c0a]">
                  {guide.badge}
                </span>
                <span aria-hidden className="text-[10px] text-[#8a98a8] transition group-open:rotate-180">
                  ▼
                </span>
              </span>
            </summary>
            <ol className="mt-2 space-y-1.5">
              {guide.steps.map((step, index) => (
                <li key={step} className="flex gap-2 text-xs leading-5 text-[#3d4f63]">
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#092044] text-[10px] font-bold text-white">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>

      {showAfterSignupNote ? (
        <p className="mt-3 text-[11px] font-semibold leading-5 text-[#5c6d7e]">
          가입·승인 후 로그인하면 <b className="text-[#092044]">내 정보 &gt; 푸시 알림</b>의 &apos;이 기기에서 알림
          받기&apos; 버튼으로 바로 켤 수 있습니다.
        </p>
      ) : null}
    </section>
  );
}
