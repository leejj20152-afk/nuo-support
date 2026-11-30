"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateMyActivityPurpose } from "@/app/actions/auth";
import {
  ACTIVITY_PURPOSE_OPTIONS,
  activityPurposeLabel,
  isAlimtalkTargetPurpose,
} from "@/lib/points-constants";
import type { ActivityPurpose } from "@/lib/types";

export function PurposeSelector({ initialPurpose }: { initialPurpose: ActivityPurpose }) {
  const router = useRouter();
  const [purpose, setPurpose] = useState<ActivityPurpose>(initialPurpose);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const currentOption =
    ACTIVITY_PURPOSE_OPTIONS.find((item) => item.value === purpose) ?? ACTIVITY_PURPOSE_OPTIONS[2];

  function handleSelect(next: ActivityPurpose) {
    if (next === purpose || pending) return;
    const prev = purpose;
    setPurpose(next);
    setFeedback(null);

    startTransition(async () => {
      const result = await updateMyActivityPurpose(next);
      if (!result.ok) {
        setPurpose(prev);
        setFeedback({ tone: "error", text: result.message });
        return;
      }
      setFeedback({
        tone: "ok",
        text: `활동 목적이 '${activityPurposeLabel(next)}'(으)로 즉시 저장되었습니다.`,
      });
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          가입·활동 목적
        </h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            isAlimtalkTargetPurpose(purpose)
              ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
              : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
          }`}
        >
          {isAlimtalkTargetPurpose(purpose) ? "알림톡 수신 대상" : "알림톡 수신 제외"}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
        {ACTIVITY_PURPOSE_OPTIONS.map((option) => {
          const selected = purpose === option.value;
          return (
            <button
              key={option.value}
              type="button"
              disabled={pending}
              onClick={() => handleSelect(option.value)}
              className={`h-10 rounded-lg text-xs font-bold transition-colors disabled:opacity-60 sm:text-sm ${
                selected
                  ? "bg-[#092044] text-white shadow-xs"
                  : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <p className="mt-2.5 text-xs leading-5 text-[#5c6d7e]">
        {currentOption.shortDesc}{" "}
        <strong className="font-semibold text-[#092044]">{currentOption.alimtalkNote}</strong>
      </p>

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
