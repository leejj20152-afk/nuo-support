import {
  directTradeStatusLabel,
  type DirectTradeCategory,
  type DirectTradeStatus,
} from "@/lib/direct-trade";

export function DirectTradeStatusPill({
  status,
  compact = false,
  overlay = false,
}: {
  status: DirectTradeStatus;
  compact?: boolean;
  overlay?: boolean;
}) {
  const label = directTradeStatusLabel(status);
  const tone = overlay
    ? status === "selling"
      ? "border border-[#bfe3dc] bg-[#f2fbf9]/95 text-[#0f6b63] shadow-xs backdrop-blur-[2px]"
      : status === "reserved"
        ? "border border-[#c89516]/60 bg-[#fdf8ed]/95 text-[#946c0a] shadow-xs backdrop-blur-[2px]"
        : "border border-slate-500/40 bg-[#092044]/85 text-white shadow-xs backdrop-blur-[2px]"
    : status === "selling"
      ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
      : status === "reserved"
        ? "border border-[#c89516]/50 bg-[#fdf8ed] text-[#946c0a]"
        : "border border-slate-300 bg-slate-100 text-slate-500";
  const sizeClass = compact
    ? "px-2 py-0.5 text-[10px] leading-none"
    : "px-2.5 py-1 text-xs leading-none";

  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-extrabold ${sizeClass} ${tone}`}
    >
      {label}
    </span>
  );
}

export function DirectTradePlaceholderThumb({
  category,
  size = "sm",
}: {
  category: DirectTradeCategory;
  size?: "sm" | "lg";
}) {
  const iconSize = size === "lg" ? 36 : 26;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#092044] to-[#153668] px-2 text-center text-white">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#f5d47a"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {category === "POS" ? (
          <>
            <rect x="3" y="4" width="18" height="12" rx="2" />
            <path d="M8 20h8M12 16v4" />
          </>
        ) : category === "키오스크" ? (
          <>
            <rect x="6" y="2.5" width="12" height="15.5" rx="2" />
            <path d="M9 7h6M9 11h6M8 21.5h8M12 18v3.5" />
          </>
        ) : category === "카드단말기" ? (
          <>
            <rect x="6" y="3" width="12" height="18" rx="2" />
            <path d="M9 7h6M9 12h2M13 12h2M9 15.5h2M13 15.5h2" />
          </>
        ) : category === "프린터" ? (
          <>
            <path d="M7 8V4h10v4" />
            <rect x="4" y="8" width="16" height="8" rx="2" />
            <path d="M7 16h10v4H7z" />
          </>
        ) : category === "소모품" ? (
          <>
            <path d="M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0V7z" />
            <path d="M12 16v5" />
          </>
        ) : (
          <>
            <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
          </>
        )}
      </svg>
      <span
        className={`max-w-full truncate font-bold text-[#f5d47a]/90 ${
          size === "lg" ? "text-xs" : "text-[10.5px]"
        }`}
      >
        {category}
      </span>
    </div>
  );
}
