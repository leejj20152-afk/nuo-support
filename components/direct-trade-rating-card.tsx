"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { submitDirectTradeRating } from "@/app/actions/direct-trade-ratings";
import { HalfStarPicker, StarIcons } from "@/components/star-rating";
import { DIRECT_TRADE_AUTO_RATING_NOTICE, DIRECT_TRADE_RATING_COMMENT_MAX } from "@/lib/direct-trade";
import { formatDateTime } from "@/lib/format";
import { formatStars5, score10ToStars5 } from "@/lib/rating-utils";

export function DirectTradeRatingCard({
  postId,
  sellerLabel,
  initialScore,
  initialComment,
  initialRatedAt,
  initialAutoRated = false,
}: {
  postId: string;
  sellerLabel: string;
  initialScore?: number | null;
  initialComment?: string | null;
  initialRatedAt?: string | null;
  initialAutoRated?: boolean;
}) {
  const router = useRouter();
  const [score, setScore] = useState<number>(10);
  const [comment, setComment] = useState("");
  const [submittedScore, setSubmittedScore] = useState<number | null>(
    typeof initialScore === "number" && initialScore >= 1 ? initialScore : null,
  );
  const [submittedComment, setSubmittedComment] = useState<string | null>(initialComment ?? null);
  const [submittedAt, setSubmittedAt] = useState<string | null>(initialRatedAt ?? null);
  const [autoRated, setAutoRated] = useState(initialAutoRated);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit() {
    setFeedback(null);
    startTransition(async () => {
      const result = await submitDirectTradeRating({
        postId,
        score,
        comment,
      });
      if (!result.ok) {
        setFeedback({ tone: "err", text: result.message });
        return;
      }
      setSubmittedScore(result.score);
      setSubmittedComment(comment.trim() || null);
      setSubmittedAt(new Date().toISOString());
      setAutoRated(false);
      setFeedback({ tone: "ok", text: result.message });
      router.refresh();
    });
  }

  if (submittedScore !== null) {
    const stars = score10ToStars5(submittedScore);
    return (
      <section
        id="direct-trade-rating"
        className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            내가 등록한 직거래 별점 평가
          </h3>
          {submittedAt ? (
            <span className="text-[11px] font-medium text-[#64748b]">
              {formatDateTime(submittedAt)} KST
            </span>
          ) : null}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-[#e7d6aa] bg-[#fdfaf2] px-3.5 py-2.5">
          <StarIcons score10={submittedScore} size="md" />
          <span className="text-sm font-extrabold text-[#092044]">별 {formatStars5(stars)}개</span>
          <span className="text-xs font-bold text-[#946c0a]">({submittedScore}점 / 10점 만점)</span>
        </div>
        {autoRated ? (
          <p className="mt-2 text-xs font-semibold text-[#946c0a]">7일 미평가로 8점이 자동 부여되었습니다.</p>
        ) : null}
        {submittedComment ? (
          <p className="mt-2 break-keep text-xs leading-5 text-[#334155]">{submittedComment}</p>
        ) : null}
        {feedback?.tone === "ok" ? (
          <p className="mt-2 text-xs font-semibold text-[#0f6b63]">{feedback.text}</p>
        ) : null}
      </section>
    );
  }

  return (
    <section
      id="direct-trade-rating"
      className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
    >
      <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
        직거래 별점 평가 (10점 만점 · 반 개=1점)
      </h3>
      <p className="mt-1.5 text-xs text-[#5c6d7e]">
        평가 대상 판매자: <strong className="font-bold text-[#092044]">{sellerLabel}</strong>
      </p>
      <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
        거래 품질을 확인하셨다면 별 반 개(1점) 단위로 판매자를 평가해 주세요. {DIRECT_TRADE_AUTO_RATING_NOTICE}
      </p>
      <div className="mt-3">
        <HalfStarPicker value={score} onChange={setScore} disabled={pending} />
      </div>
      <label className="mt-3 block">
        <span className="mb-1.5 block text-xs font-bold text-[#092044]">한줄평 (선택)</span>
        <input
          value={comment}
          maxLength={DIRECT_TRADE_RATING_COMMENT_MAX}
          onChange={(event) => setComment(event.target.value)}
          placeholder="거래 경험을 짧게 남겨 주세요"
          className="h-11 w-full rounded-xl border border-[#dfe6ee] px-3 text-sm text-[#122033] outline-none focus:border-[#092044]"
        />
      </label>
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
        disabled={pending}
        onClick={handleSubmit}
        className="mt-3.5 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white shadow-xs transition active:bg-[#123163] disabled:cursor-not-allowed disabled:bg-[#cbd5e1] disabled:text-[#64748b]"
      >
        {pending
          ? "별점 평가 저장 중..."
          : `별 ${formatStars5(score10ToStars5(score))}개 (${score}점) 평가 확정`}
      </button>
    </section>
  );
}
