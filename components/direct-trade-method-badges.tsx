import type { DirectTradeTradeMethod } from "@/lib/direct-trade";

export function DirectTradeMethodBadges({
  methods,
  max,
  compact = false,
}: {
  methods: DirectTradeTradeMethod[];
  max?: number;
  compact?: boolean;
}) {
  const visible = typeof max === "number" ? methods.slice(0, max) : methods;
  if (visible.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center ${compact ? "gap-1" : "gap-1.5"}`}>
      {visible.map((method) => (
        <span
          key={method}
          className={`inline-flex max-w-full items-center truncate rounded-md border border-[#d7e1e8] bg-[#f8fafc] font-bold text-[#334155] ${
            compact
              ? "px-1.5 py-0.5 text-[9.5px] leading-none"
              : "px-2 py-0.5 text-[11px] leading-none"
          }`}
        >
          {method}
        </span>
      ))}
    </div>
  );
}
