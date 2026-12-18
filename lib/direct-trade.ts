import { formatWon, shortSido } from "@/lib/format";
import type { MemberType } from "@/lib/types";

export const DIRECT_TRADE_CATEGORIES = [
  "POS",
  "단말기",
  "프린터·스캐너",
  "케이블·부품",
  "기타",
] as const;

export type DirectTradeCategory = (typeof DIRECT_TRADE_CATEGORIES)[number];

export const DIRECT_TRADE_CONDITIONS = ["상", "중", "하"] as const;

export type DirectTradeCondition = (typeof DIRECT_TRADE_CONDITIONS)[number];

export const DIRECT_TRADE_METHODS = ["직거래", "택배 가능"] as const;

export type DirectTradeMethod = (typeof DIRECT_TRADE_METHODS)[number];

export const DIRECT_TRADE_STATUSES = ["selling", "reserved", "sold"] as const;

export type DirectTradeStatus = (typeof DIRECT_TRADE_STATUSES)[number];

export const MAX_DIRECT_TRADE_IMAGES = 4;
export const DIRECT_TRADE_SOLD_RETENTION_DAYS = 90;
export const DIRECT_TRADE_BUCKET = "direct-trade-media";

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
  thumbnailUrl: string | null;
  imageCount: number;
  status: DirectTradeStatus;
  completedAt: string | null;
  createdAt: string;
};

export type DirectTradeDetail = {
  id: string;
  sellerId: string;
  sellerLabel: string;
  sellerMemberType: MemberType | null;
  sellerRegionSummary: string;
  sellerPhone: string | null;
  title: string;
  category: DirectTradeCategory;
  itemCondition: DirectTradeCondition;
  isFree: boolean;
  price: number;
  sido: string;
  sigungu: string;
  tradeMethod: DirectTradeMethod;
  description: string;
  imageUrls: string[];
  status: DirectTradeStatus;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DirectTradeInquiry = {
  id: string;
  postId: string;
  buyerId: string;
  buyerLabel: string;
  buyerPhone: string | null;
  message: string;
  offerPrice: number | null;
  createdAt: string;
};

export function isDirectTradeCategory(value: unknown): value is DirectTradeCategory {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_CATEGORIES as readonly string[]).includes(value)
  );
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

export function isDirectTradeStatus(value: unknown): value is DirectTradeStatus {
  return (
    typeof value === "string" &&
    (DIRECT_TRADE_STATUSES as readonly string[]).includes(value)
  );
}

export function directTradeStatusLabel(status: DirectTradeStatus) {
  if (status === "reserved") return "예약중";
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
