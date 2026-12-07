"use client";

import { useMemo, useState } from "react";
import { shortSido } from "@/lib/format";
import { REGIONS, SIDO_ORDER, regionKey, type Region, type Sido } from "@/lib/regions";

export function RegionPicker({
  value,
  onChange,
}: {
  value: Region[];
  onChange: (next: Region[]) => void;
}) {
  const [sido, setSido] = useState<Sido>(SIDO_ORDER[0]);
  const [query, setQuery] = useState("");
  const selected = useMemo(() => new Set(value.map(regionKey)), [value]);
  const trimmedQuery = query.trim();
  const names = useMemo(
    () => (trimmedQuery ? REGIONS[sido].filter((name) => name.includes(trimmedQuery)) : REGIONS[sido]),
    [sido, trimmedQuery],
  );
  const allSelected = useMemo(
    () => REGIONS[sido].every((name) => selected.has(regionKey({ sido, sigungu: name }))),
    [sido, selected],
  );

  function toggle(sigungu: string) {
    const key = regionKey({ sido, sigungu });
    if (selected.has(key)) {
      onChange(value.filter((item) => regionKey(item) !== key));
      return;
    }
    onChange([...value, { sido, sigungu }]);
  }

  function toggleSido() {
    if (allSelected) {
      onChange(value.filter((item) => item.sido !== sido));
      return;
    }
    const rest = value.filter((item) => item.sido !== sido);
    onChange([...rest, ...REGIONS[sido].map((sigungu) => ({ sido, sigungu }))]);
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          활동 가능 지역
        </p>
        <span className="rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-xs font-bold text-[#092044]">
          {value.length}곳 선택
        </span>
      </div>

      <div className="mb-3 grid grid-cols-6 gap-1.5">
        {SIDO_ORDER.map((item) => {
          const active = item === sido;
          return (
            <button
              key={item}
              type="button"
              onClick={() => {
                setSido(item);
                setQuery("");
              }}
              aria-pressed={active}
              className={`flex h-9 min-w-0 items-center justify-center whitespace-nowrap rounded-lg border px-0.5 text-xs font-bold transition-colors ${
                active
                  ? "border-[#092044] bg-[#092044] text-white"
                  : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569] hover:border-[#cbd5e1]"
              }`}
            >
              {shortSido(item)}
            </button>
          );
        })}
      </div>

      <div className="mb-2 flex w-full min-w-0 items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="시·군·구 검색"
          className="h-11 min-w-0 flex-1 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 text-base text-[#122033] outline-none placeholder:text-[#94a3b8] focus:border-[#092044] focus:bg-white"
        />
        <button
          type="button"
          onClick={toggleSido}
          className="h-11 shrink-0 whitespace-nowrap rounded-xl border border-[#dfe6ee] bg-white px-3 text-xs font-bold text-[#092044] active:bg-[#f8fafc]"
        >
          {allSelected ? `${shortSido(sido)} 해제` : `${shortSido(sido)} 전체 선택`}
        </button>
      </div>

      <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-2">
        {names.map((name) => {
          const checked = selected.has(regionKey({ sido, sigungu: name }));
          return (
            <label
              key={name}
              className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 transition-colors ${
                checked ? "bg-white font-semibold text-[#092044] shadow-[0_1px_2px_rgba(9,32,68,0.04)]" : "text-[#122033] hover:bg-white/70"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(name)}
                className="h-4.5 w-4.5 accent-[#092044]"
              />
              <span className="text-sm">{name}</span>
            </label>
          );
        })}
        {names.length === 0 ? (
          <p className="px-2 py-4 text-center text-sm text-[#5c6d7e]">검색 결과가 없습니다.</p>
        ) : null}
      </div>

      {value.length > 0 ? (
        <div className="mt-3 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
          {value.map((region) => (
            <button
              key={regionKey(region)}
              type="button"
              onClick={() => onChange(value.filter((item) => regionKey(item) !== regionKey(region)))}
              className="rounded-lg border border-[#c89516]/35 bg-[#fdf8ed] px-2.5 py-1 text-xs font-bold text-[#092044] active:bg-[#f8efe0]"
            >
              {shortSido(region.sido)} {region.sigungu} ×
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-2.5 text-xs leading-5 text-[#5c6d7e]">
          구가 있는 시는 ‘수원시 영통구’처럼 구 단위로 저장됩니다.
        </p>
      )}
    </div>
  );
}
