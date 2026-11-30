"use client";

import { useId, useState } from "react";

import {
  EMPTY_WORKER_RATING_STATS,
  formatScore10,
  formatStars5,
  score10ToStars5,
} from "@/lib/rating-utils";
import type { WorkerRatingStats } from "@/lib/types";

const STAR_PATH =
  "M12 2.25l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.14l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z";

function SingleStarSvg({
  fillRatio,
  px,
  clipPrefix,
}: {
  fillRatio: number; // 0..1
  px: number;
  clipPrefix: string;
}) {
  const clamped = Math.max(0, Math.min(1, fillRatio));
  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <clipPath id={clipPrefix}>
          <rect x="0" y="0" width={24 * clamped} height="24" />
        </clipPath>
      </defs>
      <path d={STAR_PATH} fill="#e5eaf0" stroke="#cbd5e1" strokeWidth="1" strokeLinejoin="round" />
      {clamped > 0 ? (
        <path
          d={STAR_PATH}
          fill="#c89516"
          stroke="#b08010"
          strokeWidth="0.9"
          strokeLinejoin="round"
          clipPath={`url(#${clipPrefix})`}
        />
      ) : null}
    </svg>
  );
}

/**
 * 10점 만점 점수(별 5개 = 10점, 반 개 = 1점)를 정밀 5성 아이콘으로 표시합니다.
 */
export function StarIcons({
  score10,
  size = "sm",
}: {
  score10: number;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const uid = useId();
  const stars5 = Math.max(0, Math.min(5, score10 / 2));
  const px = size === "xs" ? 12 : size === "sm" ? 14 : size === "md" ? 17 : 24;

  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((index) => {
        const ratio = Math.max(0, Math.min(1, stars5 - index));
        return (
          <SingleStarSvg
            key={index}
            fillRatio={ratio}
            px={px}
            clipPrefix={`${uid}-star-${index}`}
          />
        );
      })}
    </span>
  );
}

/**
 * 작업자 별점(평균 별점 · 10점 환산 · 누적 점수/평가 건수) + 소형 차분한 누적 수행 건수 병기 컴포넌트
 */
export function WorkerRatingBadge({
  stats,
  size = "sm",
  showCumulative = true,
  className = "",
}: {
  stats?: WorkerRatingStats | null;
  size?: "xs" | "sm" | "md";
  showCumulative?: boolean;
  className?: string;
}) {
  const safe = stats ?? EMPTY_WORKER_RATING_STATS;
  const hasRating = safe.ratingCount > 0;
  const textClass =
    size === "xs"
      ? "text-[11.5px]"
      : size === "sm"
        ? "text-xs"
        : "text-[13px]";

  return (
    <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 ${className}`}>
      <span className="inline-flex items-center gap-1">
        <StarIcons score10={hasRating ? safe.averageScore10 : 0} size={size === "md" ? "md" : "xs"} />
        {hasRating ? (
          <span className={`${textClass} font-extrabold text-[#092044]`}>
            {formatStars5(safe.averageStars5)}
            <span className="ml-0.5 font-bold text-[#946c0a]">
              ({formatScore10(safe.averageScore10)}점)
            </span>
          </span>
        ) : (
          <span className={`${textClass} font-semibold text-[#64748b]`}>미평가</span>
        )}
      </span>

      {showCumulative ? (
        <span className="text-[11px] font-medium text-[#5c6d7e]">
          누적 {safe.totalScore.toLocaleString("ko-KR")}점
          <span className="text-[#8a99a8]"> ({safe.ratingCount.toLocaleString("ko-KR")}건)</span>
        </span>
      ) : null}

      {/* 누적 수행 건수: 별점보다 작고 차분한 보조 뱃지/텍스트 */}
      <span className="inline-flex items-center rounded-md border border-[#e3e8ef] bg-[#f4f6f9] px-1.5 py-0.5 text-[10.5px] font-medium leading-none text-[#64748b]">
        수행 {safe.completedCount.toLocaleString("ko-KR")}건
      </span>
    </div>
  );
}

/**
 * 별 반 개(0.5개 = 1점) 단위 인터랙티브 10점 만점 별점 선택기
 */
export function HalfStarPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (nextScore: number) => void;
  disabled?: boolean;
}) {
  const uid = useId();
  const [hoverScore, setHoverScore] = useState<number | null>(null);
  const displayScore = !disabled && hoverScore !== null ? hoverScore : value;
  const stars5 = score10ToStars5(displayScore);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={`inline-flex items-center gap-1 ${disabled ? "opacity-50" : ""}`}
          onMouseLeave={() => setHoverScore(null)}
          role="radiogroup"
          aria-label="작업자 별점 선택 (1점부터 10점까지, 별 반 개 단위)"
        >
          {[0, 1, 2, 3, 4].map((starIdx) => {
            const leftScore = starIdx * 2 + 1;
            const rightScore = starIdx * 2 + 2;
            const ratio = Math.max(0, Math.min(1, displayScore / 2 - starIdx));
            return (
              <div key={starIdx} className="relative inline-flex h-8 w-8 items-center justify-center">
                <SingleStarSvg
                  fillRatio={ratio}
                  px={30}
                  clipPrefix={`${uid}-pick-${starIdx}`}
                />
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`별 ${(leftScore / 2).toFixed(1)}개 (${leftScore}점)`}
                  aria-checked={value === leftScore}
                  role="radio"
                  onMouseEnter={() => !disabled && setHoverScore(leftScore)}
                  onClick={() => !disabled && onChange(leftScore)}
                  className="absolute inset-y-0 left-0 w-1/2 cursor-pointer disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`별 ${(rightScore / 2).toFixed(1)}개 (${rightScore}점)`}
                  aria-checked={value === rightScore}
                  role="radio"
                  onMouseEnter={() => !disabled && setHoverScore(rightScore)}
                  onClick={() => !disabled && onChange(rightScore)}
                  className="absolute inset-y-0 right-0 w-1/2 cursor-pointer disabled:cursor-not-allowed"
                />
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-[#e7d6aa] bg-[#fdfaf2] px-3 py-1 text-right">
          <span className="text-sm font-extrabold text-[#092044]">
            별 {formatStars5(stars5)}개
          </span>
          <span className="ml-1.5 text-xs font-bold text-[#946c0a]">
            ({displayScore}점 / 10점)
          </span>
        </div>
      </div>

      {/* 모바일 터치 정확도를 위한 반 개(1점) 단위 원탭 스텝 버튼 */}
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => {
          const active = value === score;
          return (
            <button
              key={score}
              type="button"
              disabled={disabled}
              onClick={() => onChange(score)}
              className={`h-8 rounded-lg border text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                active
                  ? "border-[#092044] bg-[#092044] text-white shadow-xs"
                  : "border-[#dfe6ee] bg-white text-[#475569] hover:border-[#c89516] hover:text-[#092044]"
              }`}
            >
              {score}점
            </button>
          );
        })}
      </div>
    </div>
  );
}
