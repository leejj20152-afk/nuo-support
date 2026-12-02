import type { AdMarketCategory } from "@/lib/types";

export const MAX_HOME_AD_SLIDES = 4;
export const MAX_JOBS_AD_SLIDES = 4;
export const MAX_MARKET_AD_ORDER = 99;
export const MAX_AD_DETAIL_IMAGES = 5;

export const AD_PLACEMENTS = [
  { value: "home", label: "홈 상단", slotLabel: "홈 슬라이드", maxSlot: MAX_HOME_AD_SLIDES },
  { value: "market", label: "마켓", slotLabel: "마켓 정렬", maxSlot: 12 },
  { value: "jobs", label: "내 의뢰", slotLabel: "내 의뢰 슬라이드", maxSlot: MAX_JOBS_AD_SLIDES },
] as const;

export type AdPlacement = (typeof AD_PLACEMENTS)[number]["value"];

export function isAdPlacement(value: unknown): value is AdPlacement {
  return value === "home" || value === "market" || value === "jobs";
}

export function maxSlotForPlacement(placement: AdPlacement) {
  return placement === "market" ? MAX_MARKET_AD_ORDER : MAX_HOME_AD_SLIDES;
}
export const AD_DURATION_MONTHS_LIST = [1, 2, 3, 4, 5, 6] as const;

export const AD_MARKET_CATEGORIES: readonly AdMarketCategory[] = [
  "POS 및 주변기기",
  "소모품",
  "대행.서비스",
  "업무제휴",
  "기타",
] as const;

export function isAdMarketCategory(value: unknown): value is AdMarketCategory {
  return (
    typeof value === "string" &&
    (AD_MARKET_CATEGORIES as readonly string[]).includes(value)
  );
}
