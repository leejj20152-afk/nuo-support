"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { DirectTradeBlacklistModal } from "@/components/direct-trade-blacklist-modal";
import { DirectTradeCreateTrigger } from "@/components/direct-trade-create-modal";
import { DirectTradeMethodBadges } from "@/components/direct-trade-method-badges";
import {
  DirectTradePlaceholderThumb,
  DirectTradeStatusPill,
} from "@/components/direct-trade-status-pill";
import type { DirectTradeBlacklistItem } from "@/lib/direct-trade-blacklist";
import {
  DIRECT_TRADE_CATEGORIES,
  formatDirectTradePrice,
  normalizeDirectTradeCategory,
  type DirectTradeCategory,
  type DirectTradeStatus,
  type DirectTradeSummary,
} from "@/lib/direct-trade";
import { shortSido } from "@/lib/format";
import { SIDO_ORDER } from "@/lib/regions";
import type { MemberStatus } from "@/lib/types";

type StatusFilter = "all" | DirectTradeStatus;

export function MarketDirectClient({
  posts,
  currentUserId,
  isAdmin = false,
  isLoggedIn,
  approved,
  memberStatus,
  defaultSido,
  defaultSigungu,
  initialComposeOpen = false,
  topNotices,
  blacklistItems = [],
  blacklistCount = 0,
  blacklistSchemaReady = true,
  blacklistError = null,
}: {
  posts: DirectTradeSummary[];
  currentUserId: string | null;
  isAdmin?: boolean;
  isLoggedIn: boolean;
  approved: boolean;
  memberStatus: MemberStatus | null;
  defaultSido?: string;
  defaultSigungu?: string;
  initialComposeOpen?: boolean;
  topNotices?: React.ReactNode;
  blacklistItems?: DirectTradeBlacklistItem[];
  blacklistCount?: number;
  blacklistSchemaReady?: boolean;
  blacklistError?: string | null;
}) {
  const [keyword, setKeyword] = useState("");
  const [selectedSido, setSelectedSido] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedCategory, setSelectedCategory] = useState<DirectTradeCategory | "전체">("전체");
  const [mineOnly, setMineOnly] = useState(false);
  const [blacklistOpen, setBlacklistOpen] = useState(false);

  const normalizedPosts = useMemo(
    () =>
      posts.map((post) => ({
        ...post,
        category: normalizeDirectTradeCategory(post.category),
      })),
    [posts],
  );

  // 검색어 · 지역 · 내 물품 조건만 적용한 집합 (카테고리/상태 셀렉트 카운트 기준)
  const commonFiltered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return normalizedPosts.filter((post) => {
      if (mineOnly && currentUserId && post.sellerId !== currentUserId) return false;
      if (selectedSido && post.sido !== selectedSido) return false;
      if (q) {
        const haystack =
          `${post.title} ${post.sellerLabel} ${post.category} ${post.sido} ${post.sigungu}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [normalizedPosts, keyword, selectedSido, mineOnly, currentUserId]);

  const categoryCounts = useMemo(() => {
    const map: Record<DirectTradeCategory, number> = {
      POS: 0,
      키오스크: 0,
      카드단말기: 0,
      프린터: 0,
      소모품: 0,
      기타: 0,
    };
    let all = 0;
    for (const post of commonFiltered) {
      if (statusFilter !== "all" && post.status !== statusFilter) continue;
      all += 1;
      map[post.category] += 1;
    }
    return { all, byCategory: map };
  }, [commonFiltered, statusFilter]);

  const statusFilteredBase = useMemo(() => {
    if (selectedCategory === "전체") return commonFiltered;
    return commonFiltered.filter((post) => post.category === selectedCategory);
  }, [commonFiltered, selectedCategory]);

  const statusCounts = useMemo(() => {
    let selling = 0;
    let sold = 0;
    for (const post of statusFilteredBase) {
      if (post.status === "selling") selling += 1;
      else if (post.status === "sold") sold += 1;
    }
    return {
      all: statusFilteredBase.length,
      selling,
      sold,
    };
  }, [statusFilteredBase]);

  const visiblePosts = useMemo(() => {
    if (statusFilter === "all") return statusFilteredBase;
    return statusFilteredBase.filter((post) => post.status === statusFilter);
  }, [statusFilteredBase, statusFilter]);

  const hasActiveFilter =
    Boolean(keyword.trim()) ||
    Boolean(selectedSido) ||
    statusFilter !== "all" ||
    selectedCategory !== "전체" ||
    mineOnly;

  return (
    <div className="min-h-full bg-[#f8fafc]">
      {/* 상단 1줄 컴팩트 헤더 (타이틀 + 한 줄 설명 인라인 배치) */}
      <header className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <h1 className="shrink-0 border-l-2 border-[#c89516] pl-2 text-[17px] font-extrabold leading-none tracking-tight whitespace-nowrap text-[#092044] sm:text-lg">
              직거래
            </h1>
            <p className="min-w-0 truncate whitespace-nowrap text-[11.5px] font-medium leading-none tracking-tight text-[#5c6d7e] sm:text-xs">
              회원 간 POS·주변기기 중고·나눔 장터
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBlacklistOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-2 text-[11px] font-extrabold whitespace-nowrap text-[#b42318] active:bg-[#fde8e6]"
          >
            <span aria-hidden="true">⚠</span>
            거래주의
            {approved ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-[#b42318] px-1 text-[10px] leading-4 text-white">
                {blacklistCount}
              </span>
            ) : null}
          </button>
        </div>
      </header>

      <div className="space-y-3 px-4 pt-3 pb-28">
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
              <option value="전체">전체 품목 ({categoryCounts.all})</option>
              {DIRECT_TRADE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat} ({categoryCounts.byCategory[cat]})
                </option>
              ))}
            </select>

            <select
              aria-label="거래 상태 필터"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-9 w-full min-w-0 cursor-pointer truncate rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-2 text-[11.5px] font-bold text-[#092044] outline-none focus:border-[#092044] focus:bg-white"
            >
              <option value="all">전체 ({statusCounts.all})</option>
              <option value="selling">판매중 ({statusCounts.selling})</option>
              <option value="sold">거래완료 ({statusCounts.sold})</option>
            </select>
          </div>
        </section>

        {/* 2열 썸네일 그리드 목록 */}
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
                : "우측 하단의 '+ 물건 등록' 버튼으로 중고 POS·키오스크·카드단말기·프린터·소모품이나 나눔 물품을 등록해 보세요."}
            </p>
          </section>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {visiblePosts.map((post) => {
              const canEdit = Boolean(
                currentUserId && (post.sellerId === currentUserId || isAdmin),
              );
              return (
                <DirectTradeGridCard
                  key={post.id}
                  post={post}
                  showEditAction={mineOnly && canEdit}
                />
              );
            })}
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

      <DirectTradeBlacklistModal
        open={blacklistOpen}
        onClose={() => setBlacklistOpen(false)}
        items={blacklistItems}
        isAdmin={isAdmin}
        canView={approved}
        isLoggedIn={isLoggedIn}
        schemaReady={blacklistSchemaReady}
        loadError={blacklistError}
      />
    </div>
  );
}

function DirectTradeGridCard({
  post,
  showEditAction,
}: {
  post: DirectTradeSummary;
  showEditAction: boolean;
}) {
  const priceText = formatDirectTradePrice(post.price, post.isFree);
  const regionText = shortSido(post.sido);
  const sellerName = post.sellerLabel.trim() || "회원";
  const isSold = post.status === "sold";

  return (
    <article
      className={`group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_1px_5px_rgba(9,32,68,0.04)] transition hover:border-[#c89516]/60 ${
        isSold ? "opacity-85" : ""
      }`}
    >
      <Link
        href={`/market-direct/${post.id}`}
        prefetch
        className="flex min-w-0 flex-1 flex-col active:opacity-95"
      >
        {/* 상단 대표 썸네일 (aspect-square 꽉 채움 + 좌측 상단 상태 배지) */}
        <div className="relative aspect-square w-full overflow-hidden bg-[#f1f5f9]">
          {post.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={post.thumbnailUrl}
              alt={post.title}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <DirectTradePlaceholderThumb category={post.category} size="sm" />
          )}

          {isSold ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[#092044]/30"
            />
          ) : null}

          <div className="absolute top-2 left-2 z-10">
            <DirectTradeStatusPill status={post.status} compact overlay />
          </div>

          {post.interestCount > 0 ? (
            <span className="absolute top-2 right-2 z-10 rounded-md bg-[#c89516] px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none text-[#092044]">
              희망 {post.interestCount}
            </span>
          ) : null}

          {post.imageCount > 1 ? (
            <span className="absolute right-1.5 bottom-1.5 z-10 rounded-md bg-[#092044]/80 px-1.5 py-0.5 text-[9.5px] font-bold leading-none tabular-nums text-white">
              +{post.imageCount - 1}
            </span>
          ) : null}
        </div>

        {/* 하단 정보 (카테고리/시·도/판매자 1줄 · 제목 최대 2줄 · 가격/무료나눔) */}
        <div className="flex min-w-0 flex-1 flex-col p-2.5">
          <p className="flex min-w-0 items-center text-[11px] font-semibold leading-tight text-[#64748b]">
            <span className="shrink-0 font-bold text-[#946c0a]">{post.category}</span>
            <span className="mx-1 shrink-0 text-[#cbd5e1]" aria-hidden="true">
              ·
            </span>
            <span className="shrink-0">{regionText}</span>
            <span className="mx-1 shrink-0 text-[#cbd5e1]" aria-hidden="true">
              ·
            </span>
            <span className="min-w-0 truncate">{sellerName}</span>
          </p>

          <h2 className="mt-1 line-clamp-2 break-keep text-[13px] font-extrabold leading-[1.35] text-[#092044] group-hover:text-[#123163]">
            {post.title}
          </h2>

          <div className="mt-1.5">
            <DirectTradeMethodBadges methods={post.tradeMethods} max={2} compact />
          </div>

          <div className="mt-auto flex items-center justify-between gap-1.5 pt-2">
            {post.isFree ? (
              <span className="inline-flex max-w-full items-center truncate rounded-md border border-[#c89516]/60 bg-[#fdf8ed] px-1.5 py-0.5 text-[11.5px] font-extrabold leading-none text-[#946c0a]">
                무료 나눔
              </span>
            ) : (
              <p className="min-w-0 truncate text-[14px] font-extrabold leading-none tracking-tight tabular-nums text-[#092044]">
                {priceText}
              </p>
            )}
          </div>
        </div>
      </Link>

      {showEditAction ? (
        <div className="border-t border-[#eef2f6] bg-[#f8fafc] px-2.5 py-1.5">
          <Link
            href={`/market-direct/${post.id}?edit=1`}
            prefetch
            className="flex h-7 w-full items-center justify-center rounded-lg border border-[#092044]/25 bg-white text-[11px] font-extrabold text-[#092044] transition hover:border-[#092044] active:bg-slate-100"
          >
            수정
          </Link>
        </div>
      ) : null}
    </article>
  );
}
