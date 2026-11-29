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
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold">활동 가능 지역</p>
        <p className="text-xs font-bold text-navy">{value.length}곳 선택</p>
      </div>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
        {SIDO_ORDER.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              setSido(item);
              setQuery("");
            }}
            className={`h-10 shrink-0 rounded-full px-3 text-sm font-semibold ${
              item === sido ? "bg-navy text-white" : "bg-white text-ink"
            }`}
          >
            {shortSido(item)}
          </button>
        ))}
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="시·군·구 검색"
        className="mb-2 h-11 w-full rounded-xl border border-line bg-white px-3 text-base outline-none focus:border-navy"
      />
      <button type="button" onClick={toggleSido} className="mb-2 text-sm font-semibold text-navy">
        {allSelected ? `${shortSido(sido)} 선택 해제` : `${shortSido(sido)} 전체 선택`}
      </button>
      <div className="max-h-52 space-y-1 overflow-y-auto rounded-2xl border border-line bg-white p-2">
        {names.map((name) => {
          const checked = selected.has(regionKey({ sido, sigungu: name }));
          return (
            <label key={name} className="flex min-h-11 items-center gap-3 rounded-xl px-2 active:bg-paper">
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(name)}
                className="h-5 w-5 accent-navy"
              />
              <span className="text-sm">{name}</span>
            </label>
          );
        })}
        {names.length === 0 ? <p className="px-2 py-4 text-sm text-mute">검색 결과가 없습니다.</p> : null}
      </div>
      {value.length > 0 ? (
        <div className="mt-3 flex max-h-24 flex-wrap gap-2 overflow-y-auto">
          {value.map((region) => (
            <button
              key={regionKey(region)}
              type="button"
              onClick={() => onChange(value.filter((item) => regionKey(item) !== regionKey(region)))}
              className="rounded-full bg-navy/10 px-3 py-1.5 text-xs font-semibold text-navy"
            >
              {shortSido(region.sido)} {region.sigungu} ×
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs leading-5 text-mute">구가 있는 시는 ‘수원시 영통구’처럼 구 단위로 저장됩니다.</p>
      )}
    </div>
  );
}
