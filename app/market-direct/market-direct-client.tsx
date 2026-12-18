"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DirectTradeCreateTrigger } from "@/components/direct-trade-create-modal";
import {
  DirectTradePlaceholderThumb,
  DirectTradeStatusPill,
} from "@/components/direct-trade-status-pill";
import {
  DIRECT_TRADE_CATEGORIES,
  formatDirectTradePrice,
  formatDirectTradeRegion,
  type DirectTradeCategory,
  type DirectTradeStatus,
  type DirectTradeSummary,
} from "@/lib/direct-trade";
import { formatDateDot, shortSido } from "@/lib/format";
import { SIDO_ORDER } from "@/lib/regions";
import type { MemberStatus } from "@/lib/types";

type StatusFilter = "all" | DirectTradeStatus;

export function MarketDirectClient({
  posts,
  currentUserId,
  isLoggedIn,
  approved,
  memberStatus,
  defaultSido,
  defaultSigungu,
  initialComposeOpen = false,
  topNotices,
}: {
  posts: DirectTradeSummary[];
  currentUserId: string | null;
  isLoggedIn: boolean;
  approved: boolean;
  memberStatus: MemberStatus | null;
  defaultSido?: string;
  defaultSigungu?: string;
  initialComposeOpen?: boolean;
  topNotices?: React.ReactNode;
}) {
  const [keyword, setKeyword] = useState("");
  const [selectedSido, setSelectedSido] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedCategory, setSelectedCategory] = useState<DirectTradeCategory | "전체">("전체");
  const [mineOnly, setMineOnly] = useState(false);

  const baseFiltered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return posts.filter((post) => {
      if (mineOnly && currentUserId && post.sellerId !== currentUserId) return false;
      if (selectedSido && post.sido !== selectedSido) return false;
      if (selectedCategory !== "전체" && post.category !== selectedCategory) return false;
      if (q) {
        const haystack =
          `${post.title} ${post.sellerLabel} ${post.category} ${post.sido} ${post.sigungu}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [posts, keyword, selectedSido, selectedCategory, mineOnly, currentUserId]);

  const counts = useMemo(() => {
    let selling = 0;
    let reserved = 0;
    let sold = 0;
    for (const post of baseFiltered) {
      if (post.status === "selling") selling += 1;
      else if (post.status === "reserved") reserved += 1;
      else if (post.status === "sold") sold += 1;
    }
    return {
      all: baseFiltered.length,
      selling,
      reserved,
      sold,
    };
  }, [baseFiltered]);

  const visiblePosts = useMemo(() => {
    if (statusFilter === "all") return baseFiltered;
    return baseFiltered.filter((post) => post.status === statusFilter);
  }, [baseFiltered, statusFilter]);

  const hasActiveFilter =
    Boolean(keyword.trim()) ||
    Boolean(selectedSido) ||
    statusFilter !== "all" ||
    selectedCategory !== "전체" ||
    mineOnly;

  return (
    <div className="min-h-full bg-[#f8fafc] pb-20">
      {/* 상단 1줄 컴팩트 헤더 (타이틀 + 한 줄 설명 인라인 배치) */}
      <header className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h1 className="shrink-0 border-l-2 border-[#c89516] pl-2 text-[17px] font-extrabold leading-none tracking-tight whitespace-nowrap text-[#092044] sm:text-lg">
            직거래
          </h1>
          <p className="min-w-0 truncate whitespace-nowrap text-[11.5px] font-medium leading-none tracking-tight text-[#5c6d7e] sm:text-xs">
            회원 간 POS·주변기기 중고·나눔 장터
          </p>
        </div>
      </header>

      <div className="space-y-3 px-4 pt-3">
        {topNotices}

        {/* 통합 검색 + 지역·품목·상태 셀렉트 필터 카드 */}
        <section
          aria-label="직거래 검색 및 필터"
          className="space-y-2 rounded-2xl border border-[#e3eaf0] bg-white p-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]"
        >
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="#64748b"
                strokeWidth={1.8}
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
                aria-hidden="true"
              >
                <circle cx="9" cy="9" r="5.5" />
                <path strokeLinecap="round" d="m13.2 13.2 3.3 3.3" />
              </svg>
              <input
                type="search"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="품목·모델명·지역 검색"
                aria-label="직거래 검색어"
                className="h-9.5 w-full rounded-xl border border-[#dfe6ee] bg-[#f8fafc] pr-2.5 pl-8.5 text-[13px] text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:bg-white"
              />
            </div>

            {currentUserId ? (
              <button
                type="button"
                aria-pressed={mineOnly}
                onClick={() => setMineOnly((prev) => !prev)}
                className={`inline-flex h-9.5 shrink-0 items-center rounded-xl border px-2.5 text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                  mineOnly
                    ? "border-[#c89516] bg-[#fdf8ed] text-[#092044]"
                    : "border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
                }`}
              >
                {mineOnly ? "✓ 내 물품" : "내 물품"}
              </button>
            ) : null}

            {hasActiveFilter ? (
              <button
                type="button"
                onClick={() => {
                  setKeyword("");
                  setSelectedSido("");
                  setStatusFilter("all");
                  setSelectedCategory("전체");
                  setMineOnly(false);
                }}
                className="inline-flex h-9.5 shrink-0 items-center rounded-xl border border-[#dfe6ee] bg-white px-2 text-[11px] font-bold whitespace-nowrap text-[#5c6d7e] hover:text-[#092044]"
              >
                초기화
              </button>
            ) : null}
          </div>

          {/* 지역 · 품목 · 상태 셀렉트 박스 통합 */}
          <div className="grid grid-cols-3 gap-1.5">
            <select
              aria-label="거래 지역 필터"
              value={selectedSido}
              onChange={(e) => setSelectedSido(e.target.value)}
              className="h-9 w-full min-w-0 cursor-pointer truncate rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2 text-[11.5px] font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="">전체 지역</option>
              {SIDO_ORDER.map((item) => (
                <option key={item} value={item}>
                  {shortSido(item)}
                </option>
              ))}
            </select>

            <select
              aria-label="품목 카테고리 필터"
              value={selectedCategory}
              onChange={(e) =>
                setSelectedCategory(e.target.value as DirectTradeCategory | "전체")
              }
              className="h-9 w-full min-w-0 cursor-pointer truncate rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2 text-[11.5px] font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="전체">전체 품목</option>
              {DIRECT_TRADE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="거래 상태 필터"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-9 w-full min-w-0 cursor-pointer truncate rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2 text-[11.5px] font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="all">전체 ({counts.all})</option>
              <option value="selling">판매중 ({counts.selling})</option>
              <option value="reserved">예약중 ({counts.reserved})</option>
              <option value="sold">거래완료 ({counts.sold})</option>
            </select>
          </div>
        </section>

        {/* 목록 */}
        {visiblePosts.length === 0 ? (
          <section className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-10 text-center shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <p className="text-sm font-extrabold text-[#092044]">
              {hasActiveFilter
                ? "조건에 맞는 직거래 물품이 없습니다."
                : "아직 등록된 직거래 물품이 없습니다."}
            </p>
            <p className="mt-1.5 break-keep text-xs leading-5 text-[#5c6d7e]">
              {hasActiveFilter
                ? "검색어나 지역·품목·상태 필터를 변경해 보세요."
                : "우측 하단의 '+ 물건 등록' 버튼으로 중고 POS·단말기·프린터·부품이나 나눔 물품을 등록해 보세요."}
            </p>
          </section>
        ) : (
          <div className="space-y-2.5">
            {visiblePosts.map((post) => (
              <DirectTradeCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </div>

      {/* 하단 5탭 바 위 우하단 고정 '+ 물건 등록' 액션 버튼 (transform 미사용으로 내부 모달 전체화면 유지) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.65rem+env(safe-area-inset-bottom))] mx-auto flex w-full max-w-md justify-end px-4">
        <DirectTradeCreateTrigger
          isLoggedIn={isLoggedIn}
          approved={approved}
          memberStatus={memberStatus}
          defaultSido={defaultSido}
          defaultSigungu={defaultSigungu}
          initialOpen={initialComposeOpen}
          floating
        />
      </div>
    </div>
  );
}

function DirectTradeCard({ post }: { post: DirectTradeSummary }) {
  const priceText = formatDirectTradePrice(post.price, post.isFree);
  const regionText = formatDirectTradeRegion(post.sido, post.sigungu);
  const isSold = post.status === "sold";

  return (
    <Link
      href={`/market-direct/${post.id}`}
      prefetch
      className={`group flex gap-3 rounded-2xl border border-[#e3eaf0] bg-white p-3 shadow-[0_1px_4px_rgba(9,32,68,0.03)] transition hover:border-[#c89516]/55 active:scale-[0.995] ${
        isSold ? "opacity-80" : ""
      }`}
    >
      {/* 좌측 썸네일 */}
      <div className="relative h-22 w-22 shrink-0 overflow-hidden rounded-xl border border-[#e8eef3] bg-[#f8fafc]">
        {post.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={post.thumbnailUrl}
            alt={post.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <DirectTradePlaceholderThumb category={post.category} size="sm" />
        )}

        {isSold ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#092044]/60">
            <span className="rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-extrabold text-[#092044]">
              거래완료
            </span>
          </div>
        ) : null}

        {post.imageCount > 1 ? (
          <span className="absolute right-1 bottom-1 rounded bg-[#092044]/85 px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums text-white">
            +{post.imageCount - 1}
          </span>
        ) : null}
      </div>

      {/* 우측 본문 */}
      <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <DirectTradeStatusPill status={post.status} compact />
            <span className="inline-flex items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-[#092044]">
              {post.category}
            </span>
            <span className="text-[10.5px] font-semibold text-[#64748b]">
              상태 {post.itemCondition} · {post.tradeMethod}
            </span>
          </div>

          <h2 className="line-clamp-2 break-keep text-[14px] font-extrabold leading-snug text-[#092044] group-hover:text-[#123163]">
            {post.title}
          </h2>
        </div>

        <div className="mt-1.5 flex items-end justify-between gap-2">
          {post.isFree ? (
            <span className="inline-flex items-center rounded-lg border border-[#c89516]/60 bg-[#fdf8ed] px-2 py-0.5 text-xs font-extrabold text-[#946c0a]">
              무료 나눔
            </span>
          ) : (
            <p className="text-[15px] font-extrabold tracking-tight tabular-nums text-[#092044]">
              {priceText}
            </p>
          )}

          <p className="min-w-0 truncate text-[11px] font-medium text-[#64748b]">
            {regionText} · {formatDateDot(post.createdAt)}
          </p>
        </div>
      </div>
    </Link>
  );
}
