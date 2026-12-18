"use client";

import { useState } from "react";
import { DirectTradePlaceholderThumb } from "@/components/direct-trade-status-pill";
import type { DirectTradeCategory } from "@/lib/direct-trade";

export function DirectTradePhotoGallery({
  imageUrls,
  title,
  category,
  isSold,
}: {
  imageUrls: string[];
  title: string;
  category: DirectTradeCategory;
  isSold: boolean;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const safeIndex = activeIndex < imageUrls.length ? activeIndex : 0;

  if (imageUrls.length === 0) {
    return (
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#dfe6ee] bg-[#092044] shadow-[0_2px_10px_rgba(9,32,68,0.05)]">
        <DirectTradePlaceholderThumb category={category} size="lg" />
        {isSold ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#092044]/60">
            <span className="rounded-xl bg-white/95 px-3.5 py-1.5 text-sm font-extrabold text-[#092044] shadow">
              거래완료
            </span>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.05)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrls[safeIndex]}
          alt={`${title} 사진 ${safeIndex + 1}`}
          className="h-full w-full object-contain bg-[#f8fafc]"
        />

        {imageUrls.length > 1 ? (
          <span className="absolute right-3 bottom-3 rounded-full bg-[#092044]/85 px-2.5 py-1 text-[11px] font-bold tabular-nums text-white">
            {safeIndex + 1} / {imageUrls.length}
          </span>
        ) : null}

        {isSold ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#092044]/55">
            <span className="rounded-xl bg-white/95 px-3.5 py-1.5 text-sm font-extrabold text-[#092044] shadow">
              거래완료
            </span>
          </div>
        ) : null}
      </div>

      {imageUrls.length > 1 ? (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
          {imageUrls.map((url, idx) => {
            const selected = idx === safeIndex;
            return (
              <button
                key={`${url}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`사진 ${idx + 1} 보기`}
                className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                  selected
                    ? "border-[#c89516] ring-2 ring-[#c89516]/25"
                    : "border-[#dfe6ee] opacity-75 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={`${title} 썸네일 ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
