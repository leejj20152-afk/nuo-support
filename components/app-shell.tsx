"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const items = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/jobs", label: "내 의뢰", icon: "list" },
  { href: "/market-direct", label: "직거래", icon: "direct" },
  { href: "/market", label: "마켓", icon: "market" },
  { href: "/me", label: "내 정보", icon: "user" },
] as const;

export type IconName = (typeof items)[number]["icon"];

function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/jobs") return pathname === "/jobs" || pathname.startsWith("/jobs/");
  if (href === "/market-direct") {
    return pathname === "/market-direct" || pathname.startsWith("/market-direct/");
  }
  if (href === "/market") return pathname === "/market" || pathname.startsWith("/ads/");
  if (href === "/me") return pathname === "/me" || pathname.startsWith("/me/");
  return pathname === href;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hideNav = pathname.startsWith("/ads/partner/");

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-[#f8fafc] text-[#122033] shadow-[0_0_32px_rgba(9,32,68,0.06)]">
      <div
        className={`min-w-0 w-full flex-1 ${hideNav ? "pb-[env(safe-area-inset-bottom)]" : "pb-[calc(4.75rem+env(safe-area-inset-bottom))]"}`}
      >
        {children}
      </div>
      {hideNav ? null : (
        <nav
          aria-label="하단 주 메뉴"
          className="fixed bottom-0 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t border-[#e3eaf0] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <ul className="grid grid-cols-5 items-stretch">
            {items.map((item) => {
              const active = isActive(item.href, pathname);
              return (
                <li key={item.href} className="min-w-0">
                  <Link
                    href={item.href}
                    prefetch
                    aria-current={active ? "page" : undefined}
                    className="block min-w-0 active:bg-[#f8fafc]"
                  >
                    <NavTabContent
                      icon={item.icon}
                      label={item.label}
                      active={active}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}

function NavTabContent({
  icon,
  label,
  active,
}: {
  icon: IconName;
  label: string;
  active: boolean;
}) {
  const { pending } = useLinkStatus();
  const highlighted = active || pending;

  return (
    <span
      className={`relative flex h-16 min-w-0 flex-col items-center justify-center gap-1.5 px-0.5 whitespace-nowrap text-[10.5px] leading-none font-semibold tracking-tight transition-colors sm:text-[11px] ${
        highlighted ? "text-[#092044]" : "text-[#64748b]"
      } ${pending ? "opacity-75" : ""}`}
    >
      {highlighted ? (
        <span
          aria-hidden="true"
          className="absolute top-0 h-0.5 w-7 rounded-full bg-[#c89516]"
        />
      ) : null}
      <NavIcon name={icon} active={highlighted} />
      <span>{label}</span>
    </span>
  );
}

export function NavIcon({
  name,
  active,
}: {
  name: IconName;
  active: boolean;
}) {
  const stroke = active ? "#092044" : "#64748b";
  const common = {
    width: 21,
    height: 21,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (name === "home") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (name === "list") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M8 7h12M8 12h12M8 17h12" />
        <path d="M4 7h.01M4 12h.01M4 17h.01" />
      </svg>
    );
  }
  if (name === "direct") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="m11 17 2 2a1 1 0 1 0 3-3" />
        <path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" />
        <path d="m21 3 1 11h-2" />
        <path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" />
        <path d="M3 4h8" />
      </svg>
    );
  }
  if (name === "market") {
    return (
      <svg {...common} aria-hidden="true">
        <path d="M3.5 9.5 5.2 4.5h13.6l1.7 5" />
        <path d="M3.5 9.5a2.8 2.8 0 0 0 5.6 0 2.8 2.8 0 0 0 5.8 0 2.8 2.8 0 0 0 5.6 0" />
        <path d="M5 12v7.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V12" />
        <path d="M10 20.5v-5h4v5" />
      </svg>
    );
  }
  return (
    <svg {...common} aria-hidden="true">
      <circle cx="12" cy="8" r="3" />
      <path d="M5 19c1.4-2.6 3.7-4 7-4s5.6 1.4 7 4" />
    </svg>
  );
}
