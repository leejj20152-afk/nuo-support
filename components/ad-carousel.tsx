"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_HOME_AD_SLIDES } from "@/lib/ads-constants";
import type { AdSlide } from "@/lib/types";

const AUTO_SLIDE_INTERVAL_MS = 2000;
const SWIPE_THRESHOLD_PX = 36;

export function AdHeroCarousel({
  slides,
  canManageAds = false,
  label = "상단 광고 배너 슬라이드",
  emptyTitle = "현재 진행 중인 제휴 배너가 없습니다.",
  manageHref = "/ads/manage",
  compact = false,
  snug = false,
  bleed = false,
}: {
  slides: AdSlide[];
  canManageAds?: boolean;
  label?: string;
  emptyTitle?: string;
  manageHref?: string;
  /** 홈 상단만 세로 높이를 기존 대비 약 2/3로 줄입니다. */
  compact?: boolean;
  /** 내 의뢰 상단 배너만 더 낮춥니다. 홈 슬라이더에는 쓰지 않습니다. */
  snug?: boolean;
  /** 내 의뢰 배너만 화면 양옆 끝까지 붙입니다. */
  bleed?: boolean;
}) {
  const items = slides.slice(0, MAX_HOME_AD_SLIDES);
  const count = items.length;

  const [index, setIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isTouching, setIsTouching] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [manualTick, setManualTick] = useState(0);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);

  const safeIndex = count > 0 ? index % count : 0;

  const goTo = useCallback(
    (nextIdx: number) => {
      if (count <= 1) return;
      const wrapped = ((nextIdx % count) + count) % count;
      setIndex(wrapped);
      setManualTick((prev) => prev + 1);
    },
    [count],
  );

  useEffect(() => {
    function handleVisibility() {
      setIsPageHidden(document.visibilityState === "hidden");
    }
    handleVisibility();
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const paused = isHovered || isTouching || isFocusWithin || isPageHidden;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, AUTO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [count, paused, manualTick]);

  if (count === 0) {
    return (
      <section aria-label={label}>
        <div
          className={
            bleed
              ? "border-b border-[#e3eaf0] bg-white px-4 py-2"
              : `rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.04)] ${
                  snug ? "px-3.5 py-2" : compact ? "px-4 py-3" : "px-5 py-5"
                }`
          }
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center border-l-2 border-[#c89516] pl-2 text-xs font-bold text-[#092044]">
              제휴·공지 안내
            </span>
            {canManageAds ? (
              <Link
                href={manageHref}
                prefetch
                className="rounded-lg border border-[#d7e1e8] bg-[#f8fafc] px-2.5 py-1 text-[11px] font-bold text-[#092044] active:bg-slate-100"
              >
                배너 등록
              </Link>
            ) : null}
          </div>
          <p className={`font-bold text-[#122033] ${snug ? "mt-1 text-[13px] leading-tight" : compact ? "mt-1.5 text-[13px]" : "mt-2.5 text-sm"}`}>{emptyTitle}</p>
          <p className={`text-[#5c6d7e] ${snug ? "mt-0.5 text-[11px] leading-4" : compact ? "mt-0.5 text-xs leading-4" : "mt-1 text-xs leading-5"}`}>
            노출 기간이 시작된 활성 광고가 등록되면 최대 4페이지 슬라이드로 표시됩니다.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocusWithin(false);
        }
      }}
      className="relative select-none"
    >
      <div
        className={
          bleed
            ? "relative overflow-hidden border-b border-[#e3eaf0] bg-white"
            : "relative overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-[0_3px_14px_rgba(9,32,68,0.05)]"
        }
        onTouchStart={(event) => {
          const touch = event.touches[0];
          if (!touch) return;
          suppressClickRef.current = false;
          setIsTouching(true);
          setDragOffsetX(0);
          touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchMove={(event) => {
          const start = touchStartRef.current;
          const touch = event.touches[0];
          if (!start || !touch || count <= 1) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
            suppressClickRef.current = true;
            setDragOffsetX(Math.max(-90, Math.min(90, dx * 0.45)));
          }
        }}
        onTouchEnd={(event) => {
          const start = touchStartRef.current;
          const touch = event.changedTouches[0];
          touchStartRef.current = null;
          setDragOffsetX(0);
          setIsTouching(false);
          if (!start || !touch || count <= 1) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0) goTo(safeIndex + 1);
            else goTo(safeIndex - 1);
          }
        }}
        onTouchCancel={() => {
          touchStartRef.current = null;
          setDragOffsetX(0);
          setIsTouching(false);
        }}
      >
        <div
          className={`flex ${isTouching ? "" : "transition-transform duration-500 ease-out"}`}
          style={{
            transform: `translate3d(calc(-${safeIndex * 100}% + ${dragOffsetX}px), 0, 0)`,
          }}
        >
          {items.map((slide, idx) => {
            const cleanBadge =
              slide.badge && !/^(AD\s*SLOT|PARTNER\s*AD)/i.test(slide.badge.trim())
                ? slide.badge.trim()
                : "제휴 안내";

            return (
              <div
                key={slide.id}
                aria-hidden={idx !== safeIndex}
                className="w-full shrink-0"
              >
                <Link
                  href={`/ads/${slide.id}`}
                  prefetch
                  tabIndex={idx === safeIndex ? 0 : -1}
                  onClick={(event) => {
                    if (suppressClickRef.current) {
                      event.preventDefault();
                      suppressClickRef.current = false;
                    }
                  }}
                  className={`group relative block w-full overflow-hidden focus:outline-none ${
                    snug ? "h-[112px]" : compact ? "h-[93px]" : "aspect-[10/3] min-h-[140px]"
                  }`}
                >
                  {slide.banner_image_url ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={slide.banner_image_url}
                        alt={slide.title}
                        className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.01] ${
                          snug ? "object-[50%_20%]" : ""
                        }`}
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#092044]/75 via-[#092044]/15 to-transparent" />
                      <div
                        className={`absolute inset-x-0 bottom-0 flex flex-col justify-end ${
                          snug ? "py-1.5 pl-10 pr-[4.25rem]" : compact ? "py-2 pl-11 pr-[4.5rem]" : "px-10 py-3.5 pr-16"
                        }`}
                      >
                        <span className="w-fit rounded bg-white/95 px-2 py-0.5 text-[10px] font-bold leading-none text-[#092044]">
                          {cleanBadge}
                        </span>
                        <h2
                          className={`line-clamp-1 break-keep font-extrabold text-white ${
                            snug || compact ? "mt-1 text-[13px] leading-tight" : "mt-1 text-[15px] leading-snug"
                          }`}
                        >
                          {slide.title}
                        </h2>
                        {slide.subtitle ? (
                          <p className={`line-clamp-1 text-white/90 ${snug || compact ? "mt-0.5 text-[11px] leading-tight" : "mt-0.5 text-xs"}`}>
                            {slide.subtitle}
                          </p>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <div
                      className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br from-white via-[#fafbfd] to-[#f2f6fa] ${
                        snug ? "py-1.5 pl-10 pr-[4.25rem]" : compact ? "py-2 pl-11 pr-[4.5rem]" : "px-10 py-4 pr-14"
                      }`}
                    >
                      <div className="absolute inset-y-0 left-0 w-1 bg-[#c89516]" aria-hidden="true" />
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
                          {cleanBadge}
                        </span>
                        <span className="truncate text-[11px] font-semibold text-[#5c6d7e] group-hover:text-[#092044]">
                          자세히 보기 ›
                        </span>
                      </div>
                      <div className={snug || compact ? "mt-1" : "mt-1.5"}>
                        <h2
                          className={`break-keep font-extrabold text-[#092044] ${
                            snug || compact ? "line-clamp-1 text-[13px] leading-tight" : "line-clamp-2 text-[15px] leading-snug sm:text-base"
                          }`}
                        >
                          {slide.title}
                        </h2>
                        {slide.subtitle ? (
                          <p className={`line-clamp-1 break-keep text-[#5c6d7e] ${snug || compact ? "mt-0.5 text-[11px] leading-tight" : "mt-1 text-xs"}`}>
                            {slide.subtitle}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  )}
                </Link>
              </div>
            );
          })}
        </div>

        {/* 이전 / 다음 수동 이동 버튼 */}
        {count > 1 ? (
          <>
            <button
              type="button"
              aria-label="이전 배너"
              onClick={() => goTo(safeIndex - 1)}
              className={`absolute top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#dfe6ee] bg-white/90 text-[#092044] shadow-sm transition hover:bg-white active:scale-95 ${bleed ? "left-3" : "left-2"}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="다음 배너"
              onClick={() => goTo(safeIndex + 1)}
              className={`absolute top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[#dfe6ee] bg-white/90 text-[#092044] shadow-sm transition hover:bg-white active:scale-95 ${bleed ? "right-3" : "right-2"}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </>
        ) : null}

        {/* 페이지 카운터 (예: 1 / 4) */}
        <div
          className={`pointer-events-none absolute z-10 inline-flex items-center gap-0.5 rounded-full border border-[#dfe6ee] bg-white/95 px-2.5 py-0.5 text-[11px] font-bold tabular-nums leading-none text-[#092044] shadow-xs ${
            bleed ? "right-4" : "right-3"
          } ${snug ? "bottom-1" : compact ? "bottom-1.5" : "bottom-2.5"}`}
        >
          <span>{safeIndex + 1}</span>
          <span className="text-[#94a3b8]">/</span>
          <span className="text-[#64748b]">{count}</span>
        </div>
      </div>

      {/* 하단 인디케이터 도트 */}
      <div className={`flex items-center justify-between ${bleed ? "px-4" : "px-1"} ${snug || compact ? "mt-1.5" : "mt-2"}`}>
        <div className="flex items-center gap-1.5" role="tablist" aria-label="슬라이드 페이지 선택">
          {items.map((slide, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${idx + 1}번 배너 보기`}
                onClick={() => goTo(idx)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  active ? "w-5 bg-[#092044]" : "w-1.5 bg-[#cbd5e1] hover:bg-[#94a3b8]"
                }`}
              />
            );
          })}
        </div>

        {canManageAds ? (
          <Link
            href={manageHref}
            prefetch
            className="text-[11px] font-bold text-[#092044] hover:underline"
          >
            배너 관리 ›
          </Link>
        ) : null}
      </div>
    </section>
  );
}
