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
}: {
  slides: AdSlide[];
  canManageAds?: boolean;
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
      <section aria-label="상단 슬라이드 배너">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#102544] via-[#0b1b33] to-[#081325] px-5 py-6 shadow-[0_14px_34px_rgba(2,8,20,0.5)]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-sky-400/10 px-2.5 py-0.5 text-[10px] font-extrabold tracking-[0.14em] text-sky-300 ring-1 ring-inset ring-sky-400/25">
              AD SLIDE
            </span>
            {canManageAds ? (
              <Link
                href="/ads/manage"
                prefetch
                className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-200 ring-1 ring-inset ring-white/15 active:bg-white/15"
              >
                배너 등록
              </Link>
            ) : null}
          </div>
          <p className="mt-3 text-sm font-bold text-slate-200">현재 진행 중인 제휴 배너가 없습니다.</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            노출 기간이 시작된 활성 광고가 등록되면 최대 4페이지 슬라이드로 표시됩니다.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="상단 광고 배너 슬라이드"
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
        className="relative overflow-hidden rounded-3xl border border-white/[0.11] bg-[#0a1930] shadow-[0_16px_38px_rgba(2,8,20,0.55)]"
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
          {items.map((slide, idx) => (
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
                className="group relative block aspect-[10/3] min-h-[144px] w-full overflow-hidden focus:outline-none"
              >
                {slide.banner_image_url ? (
                  <>
                    {/* 외부/스토리지 광고 이미지 URL을 도메인 제한 없이 즉시 렌더링합니다. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={slide.banner_image_url}
                      alt={slide.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.015]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050d1a]/90 via-[#050d1a]/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end p-4 pr-16">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-amber-300 ring-1 ring-inset ring-amber-300/30 backdrop-blur-sm">
                          {slide.badge}
                        </span>
                      </div>
                      <h2 className="mt-1.5 line-clamp-1 break-keep text-[15px] font-extrabold leading-snug text-white drop-shadow">
                        {slide.title}
                      </h2>
                      {slide.subtitle ? (
                        <p className="mt-0.5 line-clamp-1 text-xs text-slate-200/90">
                          {slide.subtitle}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <div className="relative flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#122b4f] via-[#0c1e39] to-[#071224] p-4 pr-14">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-sky-400/15 blur-2xl"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 left-1/3 h-20 w-28 rounded-full bg-amber-400/10 blur-2xl"
                    />
                    <div className="relative flex items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-sky-400/15 px-2.5 py-0.5 text-[10px] font-extrabold tracking-[0.12em] text-sky-300 ring-1 ring-inset ring-sky-300/25">
                        {slide.badge}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-400 group-hover:text-sky-300">
                        상세 보기 ›
                      </span>
                    </div>
                    <div className="relative mt-2">
                      <h2 className="line-clamp-2 break-keep text-[15px] font-extrabold leading-snug text-white sm:text-base">
                        {slide.title}
                      </h2>
                      {slide.subtitle ? (
                        <p className="mt-1 line-clamp-1 break-keep text-xs text-slate-300/85">
                          {slide.subtitle}
                        </p>
                      ) : null}
                    </div>
                  </div>
                )}
              </Link>
            </div>
          ))}
        </div>

        {/* 이전 / 다음 수동 이동 버튼 */}
        {count > 1 ? (
          <>
            <button
              type="button"
              aria-label="이전 배너"
              onClick={() => goTo(safeIndex - 1)}
              className="absolute left-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#050d1a]/55 text-white/85 ring-1 ring-white/15 backdrop-blur-sm transition hover:bg-[#050d1a]/80 active:scale-95"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="다음 배너"
              onClick={() => goTo(safeIndex + 1)}
              className="absolute right-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#050d1a]/55 text-white/85 ring-1 ring-white/15 backdrop-blur-sm transition hover:bg-[#050d1a]/80 active:scale-95"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </>
        ) : null}

        {/* 페이지 카운터 (예: 1/4, 1/2) */}
        <div className="pointer-events-none absolute bottom-3 right-3 z-10 inline-flex items-center gap-1 rounded-full bg-[#050d1a]/75 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-100 ring-1 ring-inset ring-white/15 backdrop-blur-md">
          <span>{safeIndex + 1}</span>
          <span className="text-slate-400">/</span>
          <span className="text-slate-300">{count}</span>
        </div>
      </div>

      {/* 하단 인디케이터 도트 및 관리자 바로가기 */}
      <div className="mt-2.5 flex items-center justify-between px-1">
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
                  active
                    ? "w-6 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.55)]"
                    : "w-1.5 bg-slate-600 hover:bg-slate-400"
                }`}
              />
            );
          })}
        </div>

        {canManageAds ? (
          <Link
            href="/ads/manage"
            prefetch
            className="text-[11px] font-bold text-sky-300/90 hover:text-sky-200"
          >
            슬라이드 배너 관리 ›
          </Link>
        ) : null}
      </div>
    </section>
  );
}
