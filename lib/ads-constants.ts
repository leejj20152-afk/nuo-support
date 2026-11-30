import type { AdMarketCategory } from "@/lib/types";

export const MAX_HOME_AD_SLIDES = 4;
export const MAX_AD_DETAIL_IMAGES = 5;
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
