"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AD_MARKET_CATEGORIES } from "@/lib/ads-constants";
import type { AdMarketCategory, AdSlide } from "@/lib/types";

export function MarketClient({
  slides,
  initialCategory = "전체",
  canManageAds,
}: {
  slides: AdSlide[];
  initialCategory?: AdMarketCategory | "전체";
  canManageAds: boolean;
}) {
  const [selectedCategory, setSelectedCategory] = useState<AdMarketCategory | "전체">(
    initialCategory,
  );

  const counts = useMemo(() => {
    const map = new Map<AdMarketCategory, number>();
    for (const cat of AD_MARKET_CATEGORIES) map.set(cat, 0);
    for (const slide of slides) {
      map.set(slide.category, (map.get(slide.category) ?? 0) + 1);
    }
    return map;
  }, [slides]);

  const filteredSlides = useMemo(() => {
    if (selectedCategory === "전체") return slides;
    return slides.filter((slide) => slide.category === selectedCategory);
  }, [slides, selectedCategory]);

  return (
    <div className="space-y-4 px-4 pt-4">
      {/* 상단 5대 카테고리 필터 탭 */}
      <nav
        aria-label="마켓 제휴 배너 카테고리"
        className="rounded-2xl border border-[#e3eaf0] bg-white p-2.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
      >
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("전체")}
            className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-extrabold transition-colors ${
              selectedCategory === "전체"
                ? "border-[#092044] bg-[#092044] text-white"
                : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569] hover:border-[#cbd5e1] hover:text-[#092044]"
            }`}
          >
            전체
            <span
              className={`text-[10px] font-bold tabular-nums ${
                selectedCategory === "전체" ? "text-[#f2cc70]" : "text-[#64748b]"
              }`}
            >
              {slides.length}
            </span>
          </button>

          {AD_MARKET_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            const count = counts.get(category) ?? 0;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-extrabold transition-colors ${
                  active
                    ? "border-[#092044] bg-[#092044] text-white"
                    : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569] hover:border-[#cbd5e1] hover:text-[#092044]"
                }`}
              >
                {category}
                {count > 0 ? (
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      active ? "text-[#f2cc70]" : "text-[#64748b]"
                    }`}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 제휴 업체 홍보 배너 목록 */}
      {filteredSlides.length === 0 ? (
        <section className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-10 text-center shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <p className="text-sm font-extrabold text-[#092044]">
            {selectedCategory === "전체"
              ? "현재 등록된 제휴 홍보 배너가 없습니다."
              : `‘${selectedCategory}’ 카테고리에 등록된 홍보 배너가 없습니다.`}
          </p>
          <p className="mt-1.5 text-xs leading-5 text-[#5c6d7e]">
            다른 카테고리를 선택하거나 관리자·파트너 배너 등록 후 확인해 주세요.
          </p>
          {canManageAds ? (
            <Link
              href="/ads/manage"
              prefetch
              className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#092044] px-4 text-xs font-extrabold text-white active:bg-[#123163]"
            >
              제휴 홍보 배너 등록하기
            </Link>
          ) : null}
        </section>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredSlides.map((slide) => (
            <Link
              key={slide.id}
              href={`/ads/${slide.id}?from=market`}
              prefetch
              className="group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#e3eaf0] bg-white shadow-[0_1px_6px_rgba(9,32,68,0.04)] transition hover:border-[#c89516]/55 active:scale-[0.99]"
            >
              {slide.banner_image_url ? (
                <div className="relative h-8 w-full overflow-hidden bg-[#092044]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={slide.banner_image_url}
                    alt={slide.title}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-0.5 left-1 max-w-[calc(100%-8px)] truncate rounded bg-[#092044]/90 px-1 py-px text-[9px] font-extrabold leading-none text-white">
                    {slide.category}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1 bg-[#092044] px-1.5 py-1 text-white">
                  <span className="max-w-[46%] shrink-0 truncate rounded bg-[#c89516]/25 px-1 py-px text-[9px] font-extrabold leading-none text-[#f5d580]">
                    {slide.category}
                  </span>
                  <h2 className="min-w-0 flex-1 truncate text-[11px] font-extrabold leading-tight text-white">
                    {slide.title}
                  </h2>
                </div>
              )}

              <div className="flex flex-1 flex-col px-1.5 py-0.5">
                {slide.banner_image_url ? (
                  <h2 className="line-clamp-1 break-keep text-[11px] font-extrabold leading-tight text-[#092044]">
                    {slide.title}
                  </h2>
                ) : null}
                {slide.subtitle ? (
                  <p className="mt-px line-clamp-1 break-keep text-[10px] leading-tight text-[#5c6d7e]">
                    {slide.subtitle}
                  </p>
                ) : null}
                <span className="mt-px truncate text-[10px] font-extrabold leading-tight text-[#092044] group-hover:text-[#c89516]">
                  {slide.cta_label || "상세"} ›
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
