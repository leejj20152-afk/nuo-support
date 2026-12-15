"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateMyActivitySchedule } from "@/app/actions/auth";
import { ActivitySchedulePicker } from "@/components/activity-schedule-picker";
import {
  DEFAULT_ACTIVITY_SCHEDULE,
  formatActivitySchedule,
  normalizeActivitySchedule,
  type ActivitySchedule,
} from "@/lib/activity-schedule";

export function ActivityScheduleCard({
  initialSchedule,
  schemaReady,
}: {
  initialSchedule: ActivitySchedule | null;
  schemaReady: boolean;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<ActivitySchedule | null>(initialSchedule);
  const [draft, setDraft] = useState<ActivitySchedule>(initialSchedule ?? DEFAULT_ACTIVITY_SCHEDULE);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const draftValid = normalizeActivitySchedule(draft.days, draft.startHour, draft.endHour);
  const dirty = !saved || formatActivitySchedule(draftValid) !== formatActivitySchedule(saved);

  function handleSave() {
    if (!draftValid || pending) return;
    setFeedback(null);
    startTransition(async () => {
      const result = await updateMyActivitySchedule(draftValid);
      if (!result.ok) {
        setFeedback({ tone: "error", text: result.message });
        return;
      }
      setSaved(result.schedule);
      setFeedback({ tone: "ok", text: `푸시 수신 요일·시간대가 '${formatActivitySchedule(result.schedule)}'(으)로 저장되었습니다.` });
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          푸시 알림 수신 요일 · 시간대
        </h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            saved
              ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
              : "border border-[#e3eaf0] bg-[#f8fafc] text-[#5c6d7e]"
          }`}
        >
          {saved ? formatActivitySchedule(saved) : "매일 24시간 수신 (기본)"}
        </span>
      </div>

      {!saved ? (
        <p className="mt-2.5 rounded-lg border border-[#e3eaf0] bg-[#f8fafc] px-3 py-2 text-xs leading-5 text-[#5c6d7e]">
          수신 요일·시간대를 따로 설정하지 않아 현재 매일 24시간 담당 지역 의뢰 푸시 알림을 받습니다. 알림을 받고 싶은 요일·시간대만 아래에서 지정해 저장할 수 있습니다.
        </p>
      ) : null}

      <div className="mt-3">
        <ActivitySchedulePicker value={draft} onChange={setDraft} disabled={pending || !schemaReady} />
      </div>

      <p className="mt-2.5 text-xs leading-5 text-[#5c6d7e]">
        의뢰 요청시간(당일긴급은 의뢰 등록 시각)이 이 요일·시간대에 포함될 때만 활동 지역 의뢰 푸시 알림이 발송됩니다. 매칭·작업희망 등 내 의뢰와 직접 관련된 알림은 이 설정과 상관없이 항상 받습니다.
      </p>

      {!schemaReady ? (
        <p role="alert" className="mt-2.5 rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2 text-xs font-semibold text-[#b42318]">
          푸시 수신 시간 설정 DB가 아직 준비되지 않았습니다. 관리자에게 문의해 주세요.
        </p>
      ) : null}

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

      <button
        type="button"
        onClick={handleSave}
        disabled={!draftValid || !dirty || pending || !schemaReady}
        className="mt-3.5 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white transition active:bg-[#123163] disabled:opacity-45"
      >
        {pending ? "저장 중..." : dirty ? "푸시 수신 요일·시간대 저장" : "저장됨"}
      </button>
    </section>
  );
}
