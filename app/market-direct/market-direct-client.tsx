"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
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

type StatusFilter = "all" | DirectTradeStatus;

export function MarketDirectClient({
  posts,
  currentUserId,
  isLoggedIn,
  approved,
}: {
  posts: DirectTradeSummary[];
  currentUserId: string | null;
  isLoggedIn: boolean;
  approved: boolean;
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
    <div className="space-y-3">
      {/* 검색 + 지역 + 상태 필터 카드 */}
      <section
        aria-label="직거래 검색 및 필터"
        className="space-y-2.5 rounded-2xl border border-[#e3eaf0] bg-white p-3.5 shadow-[0_1px_6px_rgba(9,32,68,0.03)]"
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="#64748b"
              strokeWidth={1.8}
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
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
              className="h-10 w-full rounded-xl border border-[#dfe6ee] bg-[#f8fafc] pr-3 pl-9 text-sm text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:bg-white"
            />
          </div>

          <select
            aria-label="거래 지역 필터"
            value={selectedSido}
            onChange={(e) => setSelectedSido(e.target.value)}
            className="h-10 shrink-0 cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] pr-2.5 pl-3 text-xs font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
          >
            <option value="">전체 지역</option>
            {SIDO_ORDER.map((item) => (
              <option key={item} value={item}>
                {shortSido(item)}
              </option>
            ))}
          </select>
        </div>

        {/* 카테고리 칩 */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-0.5">
          {(["전체", ...DIRECT_TRADE_CATEGORIES] as const).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex h-8 shrink-0 items-center rounded-xl border px-2.5 text-xs font-extrabold whitespace-nowrap transition-colors ${
                  active
                    ? "border-[#092044] bg-[#092044] text-white"
                    : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569] hover:border-[#cbd5e1]"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* 상태 필터 + 내 글 토글 */}
        <div className="border-t border-[#eef2f6] pt-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ["all", `전체 (${counts.all})`],
                ["selling", `판매중 (${counts.selling})`],
                ["reserved", `예약중 (${counts.reserved})`],
                ["sold", `거래완료 (${counts.sold})`],
              ] as const
            ).map(([val, label]) => {
              const active = statusFilter === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatusFilter(val)}
                  className={`h-8 rounded-lg px-1 text-[11px] font-bold whitespace-nowrap transition-colors ${
                    active
                      ? val === "sold"
                        ? "bg-slate-600 text-white"
                        : "bg-[#092044] text-white"
                      : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {currentUserId || hasActiveFilter ? (
            <div className="mt-2 flex items-center justify-between gap-2">
              {currentUserId ? (
                <button
                  type="button"
                  aria-pressed={mineOnly}
                  onClick={() => setMineOnly((prev) => !prev)}
                  className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                    mineOnly
                      ? "border-[#c89516] bg-[#fdf8ed] text-[#092044]"
                      : "border-[#dfe6ee] bg-white text-[#5c6d7e]"
                  }`}
                >
                  {mineOnly ? "✓ 내 등록 물품만 보는 중" : "내 등록 물품만 보기"}
                </button>
              ) : (
                <span />
              )}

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
                  className="text-[11px] font-bold text-[#5c6d7e] underline underline-offset-2 hover:text-[#092044]"
                >
                  필터 초기화
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* 비로그인 안내 배너 (목록 열람은 허용하되 등록·연락은 승인 회원 보호 안내) */}
      {!isLoggedIn ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-2.5">
          <p className="min-w-0 break-keep text-xs font-medium leading-4 text-[#7a5608]">
            물건 등록 및 판매자 문의·연락은 <strong className="font-extrabold text-[#092044]">로그인한 승인 회원</strong>만 이용할 수 있습니다.
          </p>
          <Link
            href="/login?next=/market-direct"
            prefetch
            className="inline-flex h-7 shrink-0 items-center rounded-lg bg-[#092044] px-2.5 text-[11px] font-extrabold whitespace-nowrap text-white"
          >
            로그인
          </Link>
        </div>
      ) : !approved ? (
        <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-2.5 text-xs font-medium leading-5 text-[#7a5608]">
          가입 승인 완료 후 직거래 물건 등록 및 판매자 문의·연락 기능을 이용하실 수 있습니다.
        </div>
      ) : null}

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
              ? "검색어나 지역·상태 필터를 변경해 보세요."
              : "보유 중인 중고 POS·단말기·프린터·부품이나 나눔 물품을 첫 번째로 등록해 보세요."}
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
