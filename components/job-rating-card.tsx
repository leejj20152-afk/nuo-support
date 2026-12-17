"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { submitJobRating } from "@/app/actions/jobs";
import { HalfStarPicker, StarIcons } from "@/components/star-rating";
import { formatDateTime } from "@/lib/format";
import { getRatingEligibility, nowKstIso } from "@/lib/kst";
import { formatStars5, score10ToStars5 } from "@/lib/rating-utils";

export function JobRatingCard({
  jobId,
  completedAt,
  isRequester,
  isAccepter = false,
  workerLabel,
  initialScore,
  initialRatedAt,
  compact = false,
}: {
  jobId: string;
  completedAt: string | null;
  isRequester: boolean;
  isAccepter?: boolean;
  workerLabel?: string | null;
  initialScore?: number | null;
  initialRatedAt?: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [score, setScore] = useState<number>(10);
  const [submittedScore, setSubmittedScore] = useState<number | null>(
    typeof initialScore === "number" && initialScore >= 1 ? initialScore : null,
  );
  const [submittedAt, setSubmittedAt] = useState<string | null>(initialRatedAt ?? null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const eligibility = getRatingEligibility(completedAt, nowMs);

  // KST 기준 익일 12:00:00 도달 시 별도 수동 새로고침 없이 자동으로 평가 잠금 해제
  useEffect(() => {
    if (!eligibility.isCompleted || eligibility.canRate || !eligibility.openAtMs) return;
    const waitMs = Math.min(2_147_483_647, Math.max(250, eligibility.openAtMs - Date.now() + 50));
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [eligibility.isCompleted, eligibility.canRate, eligibility.openAtMs]);

  if (!completedAt || (!isRequester && !isAccepter)) {
    return null;
  }

  // 1) 이미 평가가 완료된 경우 (의뢰자·작업자 공통 열람)
  if (submittedScore !== null) {
    const stars = score10ToStars5(submittedScore);
    return (
      <section
        className={`rounded-2xl border border-[#e3eaf0] bg-white ${
          compact ? "p-3.5" : "p-5"
        } shadow-[0_2px_10px_rgba(9,32,68,0.04)]`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            {isRequester ? "내가 등록한 작업자 별점 평가" : "의뢰자가 등록한 별점 평가"}
          </h3>
          {submittedAt ? (
            <span className="text-[11px] font-medium text-[#64748b]">
              {formatDateTime(submittedAt)} KST
            </span>
          ) : null}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-[#e7d6aa] bg-[#fdfaf2] px-3.5 py-2.5">
          <StarIcons score10={submittedScore} size="md" />
          <span className="text-sm font-extrabold text-[#092044]">
            별 {formatStars5(stars)}개
          </span>
          <span className="text-xs font-bold text-[#946c0a]">
            ({submittedScore}점 / 10점 만점)
          </span>
        </div>

        {feedback?.tone === "ok" ? (
          <p className="mt-2 text-xs font-semibold text-[#0f6b63]">{feedback.text}</p>
        ) : null}
      </section>
    );
  }

  // 2) 매칭 작업자 본인이 미평가 건을 조회하는 경우
  if (!isRequester && isAccepter) {
    return (
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.03)]">
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          의뢰자 별점 평가 상태
        </p>
        <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
          아직 의뢰자의 별점 평가가 등록되지 않았습니다. 작업 완료 후 익일 12:00(KST)부터 의뢰자가 평가할 수 있습니다.
        </p>
      </section>
    );
  }

  // 3) 의뢰자 평가 화면 (익일 12:00 KST 오픈 전 잠금 vs 오픈 후 제출 가능)
  function handleSubmit() {
    setFeedback(null);
    startTransition(async () => {
      const result = await submitJobRating(jobId, score);
      if (!result.ok) {
        setFeedback({ tone: "err", text: result.message });
        return;
      }
      setSubmittedScore(result.score);
      setSubmittedAt(nowKstIso());
      setFeedback({ tone: "ok", text: result.message });
      router.refresh();
    });
  }

  return (
    <section
      className={`rounded-2xl border border-[#e3eaf0] bg-white ${
        compact ? "p-3.5" : "p-5"
      } shadow-[0_2px_10px_rgba(9,32,68,0.04)]`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          작업자 별점 평가 (10점 만점 · 반 개=1점)
        </h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            eligibility.canRate
              ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
              : "border border-[#e7d6aa] bg-[#fdfaf2] text-[#946c0a]"
          }`}
        >
          {eligibility.canRate ? "평가 가능" : "평가 대기"}
        </span>
      </div>

      {workerLabel ? (
        <p className="mt-1.5 text-xs text-[#5c6d7e]">
          평가 대상 작업자: <strong className="font-bold text-[#092044]">{workerLabel}</strong>
        </p>
      ) : null}

      {!eligibility.canRate ? (
        <div className="mt-3 rounded-xl border border-[#e7d6aa] bg-[#fdfaf2] px-3.5 py-3">
          <p className="text-xs font-bold leading-5 text-[#092044]">
            작업 완료 후 현장 안정성 확인을 위해 일정 시간 경과 후 평가할 수 있습니다.
          </p>
          <p className="mt-1 text-[11px] text-[#5c6d7e]">
            평가 오픈 시각:{" "}
            <strong className="font-bold text-[#946c0a]">
              {eligibility.openAtLabel ?? "익일 12:00 KST"}
            </strong>{" "}
            (완료 보고: {formatDateTime(completedAt)} KST)
          </p>
        </div>
      ) : (
        <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
          현장 작업 품질과 안정성을 확인하셨다면 별 반 개(1점) 단위로 작업자를 평가해 주세요.
        </p>
      )}

      <div className="mt-3">
        <HalfStarPicker
          value={score}
          onChange={setScore}
          disabled={!eligibility.canRate || pending}
        />
      </div>

      {feedback ? (
        <p
          className={`mt-2.5 text-xs font-semibold ${
            feedback.tone === "ok" ? "text-[#0f6b63]" : "text-[#b42318]"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}

      <button
        type="button"
        disabled={!eligibility.canRate || pending}
        onClick={handleSubmit}
        className="mt-3.5 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white shadow-xs transition active:bg-[#123163] disabled:cursor-not-allowed disabled:bg-[#cbd5e1] disabled:text-[#64748b]"
      >
        {pending
          ? "별점 평가 저장 중..."
          : eligibility.canRate
            ? `별 ${formatStars5(score10ToStars5(score))}개 (${score}점) 평가 확정`
            : `${eligibility.openAtLabel ?? "익일 12:00 KST"}부터 평가 가능`}
      </button>
    </section>
  );
}
