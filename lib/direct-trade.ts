import { formatWon, shortSido } from "@/lib/format";
import type { MemberType } from "@/lib/types";

export const DIRECT_TRADE_CATEGORIES = [
  "POS",
  "키오스크",
  "카드단말기",
  "프린터",
  "소모품",
  "기타",
] as const;

export type DirectTradeCategory = (typeof DIRECT_TRADE_CATEGORIES)[number];

/** 기존 DB에 저장된 구(레거시) 카테고리 값을 현재 6종 카테고리로 호환 매핑 */
export const LEGACY_DIRECT_TRADE_CATEGORY_MAP: Record<string, DirectTradeCategory> = {
  단말기: "카드단말기",
  "프린터·스캐너": "프린터",
  "케이블·부품": "소모품",
};

/** DB 체크 제약이 아직 구 스키마인 환경에서 저장 호환이 필요한 경우의 역매핑 */
export const LEGACY_DB_CATEGORY_FALLBACK_MAP: Partial<Record<DirectTradeCategory, string>> = {
  카드단말기: "단말기",
  프린터: "프린터·스캐너",
  소모품: "케이블·부품",
};

export const DIRECT_TRADE_CONDITIONS = ["상", "중", "하"] as const;

export type DirectTradeCondition = (typeof DIRECT_TRADE_CONDITIONS)[number];

export const DIRECT_TRADE_METHODS = ["직거래", "택배 가능"] as const;

export type DirectTradeMethod = (typeof DIRECT_TRADE_METHODS)[number];

export const DIRECT_TRADE_TRADE_METHODS = [
  "대면 직거래",
  "택배 착불",
  "안전결제(에스크로) 가능",
  "선입금 택배",
] as const;

export type DirectTradeTradeMethod = (typeof DIRECT_TRADE_TRADE_METHODS)[number];

export const DIRECT_TRADE_STATUSES = ["selling", "sold"] as const;

export type DirectTradeStatus = (typeof DIRECT_TRADE_STATUSES)[number];

export const MAX_DIRECT_TRADE_IMAGES = 4;
export const DIRECT_TRADE_SOLD_RETENTION_DAYS = 7;
export const DIRECT_TRADE_RATING_REMINDER_DAYS = 3;
export const DIRECT_TRADE_AUTO_RATING_SCORE = 8;
export const DIRECT_TRADE_RATING_COMMENT_MAX = 80;
export const DIRECT_TRADE_BUCKET = "direct-trade-media";
export const DIRECT_TRADE_RETENTION_NOTICE =
  "거래완료 후 7일이 지나면 게시글과 사진은 자동 영구 삭제됩니다. (거래 평점은 영구 보존)";
export const DIRECT_TRADE_AUTO_RATING_NOTICE =
  "거래완료 후 7일 내 미평가 시 8점이 자동 부여됩니다.";

export type DirectTradeSummary = {
  id: string;
  sellerId: string;
  sellerLabel: string;
  title: string;
  category: DirectTradeCategory;
  itemCondition: DirectTradeCondition;
  isFree: boolean;
  price: number;
  sido: string;
  sigungu: string;
  tradeMethod: DirectTradeMethod;
  tradeMethods: DirectTradeTradeMethod[];
  thumbnailUrl: string | null;
  imageCount: number;
  status: DirectTradeStatus;
  completedAt: string | null;
  createdAt: string;
  interestCount: number;
  sellerDirectTradeRatingAverage: number;
  sellerDirectTradeRatingCount: number;
};

export type DirectTradeDetail = {
  id: string;
  sellerId: string;
  sellerLabel: string;
  sellerMemberType: MemberType | null;
  sellerRegionSummary: string;
  sellerPhone: string | null;
  sellerHasLogo: boolean;
  sellerJoinedAt: string | null;
  sellerRatingTotal: number;
  sellerRatingCount: number;
  sellerRatingAverage: number;
  sellerCompletedCount: number;
  title: string;
  category: DirectTradeCategory;
  itemCondition: DirectTradeCondition;
  isFree: boolean;
  price: number;
  sido: string;
  sigungu: string;
  tradeMethod: DirectTradeMethod;
  tradeMethods: DirectTradeTradeMethod[];
  description: string;
  imageUrls: string[];
  status: DirectTradeStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  buyerId: string | null;
  ratingScore: number | null;
  ratingComment: string | null;
  ratingCreatedAt: string | null;
  ratingIsAuto: boolean;
  sellerDirectTradeRatingAverage: number;
  sellerDirectTradeRatingCount: number;
};

export function isDirectTradeCategory(value: unknown): value is DirectTradeCategory {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function normalizeDirectTradeCategory(value: unknown): DirectTradeCategory {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (isDirectTradeCategory(trimmed)) return trimmed;
    const mapped = LEGACY_DIRECT_TRADE_CATEGORY_MAP[trimmed];
    if (mapped) return mapped;
  }
  return "기타";
}

export function isDirectTradeCondition(value: unknown): value is DirectTradeCondition {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_CONDITIONS as readonly string[]).includes(value)
  );
}

export function isDirectTradeMethod(value: unknown): value is DirectTradeMethod {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_METHODS as readonly string[]).includes(value)
  );
}

export function isDirectTradeTradeMethod(value: unknown): value is DirectTradeTradeMethod {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_TRADE_METHODS as readonly string[]).includes(value)
  );
}

export function normalizeDirectTradeTradeMethods(
  value: unknown,
  fallbackMethod?: unknown,
): DirectTradeTradeMethod[] {
  const selected: DirectTradeTradeMethod[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isDirectTradeTradeMethod(item) && !selected.includes(item)) {
        selected.push(item);
      }
    }
  }
  if (selected.length > 0) return selected;
  if (fallbackMethod === "택배 가능") return ["대면 직거래", "택배 착불"];
  return ["대면 직거래"];
}

export function legacyDirectTradeMethodFromTradeMethods(
  methods: readonly DirectTradeTradeMethod[],
): DirectTradeMethod {
  if (methods.includes("택배 착불") || methods.includes("선입금 택배")) {
    return "택배 가능";
  }
  return "직거래";
}

export function isDirectTradeStatus(value: unknown): value is DirectTradeStatus {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_STATUSES as readonly string[]).includes(value)
  );
}

/** 레거시 `reserved` 값은 판매중으로 정규화한다. */
export function normalizeDirectTradeStatus(value: unknown): DirectTradeStatus {
  if (value === "sold") return "sold";
  return "selling";
}

export function directTradeStatusLabel(status: DirectTradeStatus) {
  if (status === "sold") return "거래완료";
  return "판매중";
}

export function directTradeConditionHint(condition: DirectTradeCondition) {
  if (condition === "상") return "사용감 적음 · 깨끗함";
  if (condition === "하") return "사용감 많음 · 부품/수리용";
  return "일반 사용감 · 정상 작동";
}

export function formatDirectTradePrice(price: number, isFree: boolean) {
  if (isFree || price <= 0) return "나눔";
  return `${formatWon(price)}원`;
}

export function formatDirectTradeRegion(sido: string, sigungu: string) {
  const short = shortSido(sido);
  if (!sigungu || sigungu === "전체") return short;
  return `${short} ${sigungu}`;
}

export function extractDirectTradeStoragePath(url: string): string | null {
  if (typeof url !== "string" || !url) return null;
  const marker = `/storage/v1/object/public/${DIRECT_TRADE_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + marker.length).split("?")[0]?.trim() ?? "";
  if (!rawPath || rawPath.includes("..")) return null;
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}
