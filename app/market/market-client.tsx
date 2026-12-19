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
    <div className="space-y-3.5 px-4 pt-3.5">
      {/* 상단 카테고리 셀렉트 박스 필터 */}
      <section
        aria-label="마켓 제휴 배너 카테고리"
        className="rounded-2xl border border-[#e3eaf0] bg-white p-2.5 shadow-[0_1px_6px_rgba(9,32,68,0.03)]"
      >
        <div className="flex items-center gap-2">
          <label
            htmlFor="market-category-select"
            className="shrink-0 border-l-2 border-[#c89516] pl-2 text-xs font-extrabold whitespace-nowrap text-[#092044]"
          >
            카테고리
          </label>

          <select
            id="market-category-select"
            aria-label="마켓 제휴 배너 카테고리 선택"
            value={selectedCategory}
            onChange={(e) =>
              setSelectedCategory(e.target.value as AdMarketCategory | "전체")
            }
            className={`h-9.5 min-w-0 flex-1 cursor-pointer truncate rounded-xl border px-3 text-[12.5px] font-bold text-[#092044] outline-none transition focus:border-[#c89516] focus:bg-white focus:ring-2 focus:ring-[#c89516]/20 ${
              selectedCategory !== "전체"
                ? "border-[#c89516]/75 bg-[#fdf8ed]/60"
                : "border-[#dfe6ee] bg-[#f8fafc]"
            }`}
          >
            <option value="전체">전체 카테고리 ({slides.length})</option>
            {AD_MARKET_CATEGORIES.map((category) => {
              const count = counts.get(category) ?? 0;
              return (
                <option key={category} value={category}>
                  {category} ({count})
                </option>
              );
            })}
          </select>

          {selectedCategory !== "전체" ? (
            <button
              type="button"
              onClick={() => setSelectedCategory("전체")}
              className="inline-flex h-9.5 shrink-0 items-center rounded-xl border border-[#dfe6ee] bg-white px-2.5 text-[11px] font-bold whitespace-nowrap text-[#5c6d7e] transition hover:border-[#c89516]/55 hover:text-[#092044]"
            >
              초기화
            </button>
          ) : null}
        </div>
      </section>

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
                <div className="relative h-16 w-full overflow-hidden bg-[#092044]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={slide.banner_image_url}
                    alt={slide.title}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute top-1 left-1 max-w-[calc(100%-8px)] truncate rounded bg-[#092044]/90 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                    {slide.category}
                  </span>
                </div>
              ) : (
                <div className="bg-[#092044] px-2 py-2 text-white">
                  <span className="inline-flex max-w-full truncate rounded bg-[#c89516]/25 px-1.5 py-0.5 text-[9px] font-extrabold text-[#f5d580]">
                    {slide.category}
                  </span>
                  <h2 className="mt-1 line-clamp-2 break-keep text-[12px] font-extrabold leading-4 text-white">
                    {slide.title}
                  </h2>
                </div>
              )}

              <div className="flex flex-1 flex-col px-2 py-1.5">
                {slide.banner_image_url ? (
                  <h2 className="line-clamp-2 break-keep text-[12px] font-extrabold leading-4 text-[#092044]">
                    {slide.title}
                  </h2>
                ) : null}
                {slide.subtitle ? (
                  <p className="mt-0.5 line-clamp-1 break-keep text-[10px] leading-4 text-[#5c6d7e]">
                    {slide.subtitle}
                  </p>
                ) : null}
                <span className="mt-1 text-[10px] font-extrabold text-[#092044] group-hover:text-[#c89516]">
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
