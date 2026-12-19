"use client";

import { useState, useTransition } from "react";
import { searchDirectTradeBuyerCandidates } from "@/app/actions/direct-trade-ratings";
import type { DirectTradeBuyerCandidate } from "@/lib/direct-trade-ratings";

export function DirectTradeBuyerPicker({
  postId,
  recommendations,
  selected,
  onSelect,
  disabled = false,
}: {
  postId: string;
  recommendations: DirectTradeBuyerCandidate[];
  selected: DirectTradeBuyerCandidate | null;
  onSelect: (buyer: DirectTradeBuyerCandidate | null) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DirectTradeBuyerCandidate[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSearch() {
    const trimmed = query.replace(/\s+/g, " ").trim();
    if (!trimmed) {
      setResults([]);
      setSearchMessage("업체명 또는 이름을 입력해 주세요.");
      return;
    }
    startTransition(async () => {
      const result = await searchDirectTradeBuyerCandidates({ postId, query: trimmed });
      if (!result.ok) {
        setResults([]);
        setSearchMessage(result.message);
        return;
      }
      setResults(result.items);
      setSearchMessage(result.items.length === 0 ? "검색된 승인 회원이 없습니다." : null);
    });
  }

  return (
    <div className="space-y-2.5">
      <p className="text-[13px] font-extrabold text-[#092044]">구매 회원 지정 (선택)</p>
      <p className="break-keep text-xs leading-5 text-[#5c6d7e]">
        구매희망자를 바로 고르거나, 전화로 거래한 승인 회원을 검색해 지정할 수 있습니다. 외부 비회원 거래는 지정 없이 완료할 수 있습니다.
      </p>

      {recommendations.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-[#946c0a]">구매희망자 원클릭 추천</p>
          {recommendations.map((item) => {
            const active = selected?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(item)}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? "border-[#092044] bg-[#092044] text-white"
                    : "border-[#dfe6ee] bg-white text-[#092044] active:bg-slate-50"
                }`}
              >
                <p className="text-xs font-extrabold">{item.label}</p>
                <p className={`mt-0.5 text-[11px] ${active ? "text-slate-200" : "text-[#64748b]"}`}>
                  {item.region || "지역 미등록"}
                  {item.note ? ` · ${item.note}` : ""}
                </p>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex gap-1.5">
        <input
          value={query}
          disabled={disabled}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="업체명·이름 검색"
          className="h-10 min-w-0 flex-1 rounded-xl border border-[#dfe6ee] px-3 text-xs text-[#122033] outline-none focus:border-[#092044]"
        />
        <button
          type="button"
          disabled={disabled || pending}
          onClick={handleSearch}
          className="h-10 shrink-0 rounded-xl border border-[#092044] bg-white px-3 text-xs font-extrabold text-[#092044] disabled:opacity-50"
        >
          {pending ? "검색 중" : "검색"}
        </button>
      </div>
      {searchMessage ? <p className="text-[11px] text-[#64748b]">{searchMessage}</p> : null}
      {results.map((item) => {
        const active = selected?.id === item.id;
        return (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(item)}
            className={`w-full rounded-xl border px-3 py-2 text-left ${
              active
                ? "border-[#092044] bg-[#092044] text-white"
                : "border-[#dfe6ee] bg-[#f8fafc] text-[#092044]"
            }`}
          >
            <p className="text-xs font-extrabold">{item.label}</p>
            <p className={`mt-0.5 text-[11px] ${active ? "text-slate-200" : "text-[#64748b]"}`}>
              {item.region || "지역 미등록"}
            </p>
          </button>
        );
      })}

      <button
        type="button"
        disabled={disabled}
        onClick={() => onSelect(null)}
        className={`w-full rounded-xl border px-3 py-2 text-xs font-extrabold ${
          selected
            ? "border-[#dfe6ee] bg-white text-[#475569]"
            : "border-[#092044] bg-[#f8fafc] text-[#092044]"
        }`}
      >
        선택 안 함 (외부 거래)
      </button>
    </div>
  );
}
