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
        <div className="space-y-3.5">
          {filteredSlides.map((slide) => (
            <Link
              key={slide.id}
              href={`/ads/${slide.id}?from=market`}
              prefetch
              className="group block overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.04)] transition hover:border-[#c89516]/55 active:scale-[0.995]"
            >
              {slide.banner_image_url ? (
                <div className="relative aspect-[10/3] w-full overflow-hidden border-b border-[#e8eef3] bg-[#092044]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={slide.banner_image_url}
                    alt={slide.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <span className="absolute top-2.5 left-2.5 rounded-lg border border-[#c89516]/45 bg-[#092044]/90 px-2.5 py-0.5 text-[11px] font-extrabold text-white backdrop-blur-xs">
                    {slide.category}
                  </span>
                </div>
              ) : (
                <div className="relative overflow-hidden border-b border-[#0d2d5e] bg-gradient-to-br from-[#092044] via-[#0d2d5e] to-[#123a75] px-4 py-4 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-md border border-[#c89516]/60 bg-[#c89516]/20 px-2.5 py-0.5 text-[11px] font-extrabold text-[#f5d580]">
                      {slide.category}
                    </span>
                    <span className="text-[11px] font-semibold text-white/75">
                      {slide.contact_name || "제휴 파트너"}
                    </span>
                  </div>
                  <h2 className="mt-2.5 line-clamp-2 break-keep text-base font-extrabold leading-snug text-white">
                    {slide.title}
                  </h2>
                </div>
              )}

              <div className="p-4">
                {slide.banner_image_url ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#092044]">
                        {slide.category}
                      </span>
                      {slide.contact_name ? (
                        <span className="truncate text-xs font-semibold text-[#5c6d7e]">
                          {slide.contact_name}
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-2 line-clamp-2 break-keep text-[15px] font-extrabold leading-snug text-[#092044]">
                      {slide.title}
                    </h2>
                  </>
                ) : null}

                {slide.subtitle ? (
                  <p className="mt-1 line-clamp-2 break-keep text-xs leading-5 text-[#5c6d7e]">
                    {slide.subtitle}
                  </p>
                ) : null}

                <div className="mt-3 flex items-center justify-between border-t border-[#eef2f6] pt-2.5">
                  <span className="text-xs font-semibold text-[#5c6d7e]">
                    {slide.contact_name || "제휴 안내 상세 보기"}
                  </span>
                  <span className="text-xs font-extrabold text-[#092044] group-hover:text-[#c89516]">
                    {slide.cta_label || "상세 보기"} ›
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
