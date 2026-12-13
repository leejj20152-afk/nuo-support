"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const items = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/jobs", label: "내 의뢰", icon: "list" },
  { href: "/market", label: "마켓", icon: "market" },
  { href: "/me", label: "내 정보", icon: "user" },
] as const;

export type IconName = (typeof items)[number]["icon"];

/** 로그인 없이 보는 공개 소개 화면은 하단 가입 버튼이 가려지지 않도록 앱 하단 탭을 숨깁니다. */
const NAV_HIDDEN_PATHS = ["/intro"];

function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/jobs") return pathname === "/jobs" || pathname.startsWith("/jobs/");
  if (href === "/market") return pathname === "/market" || pathname.startsWith("/ads/");
  return pathname === href;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const hideNav = NAV_HIDDEN_PATHS.includes(pathname);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col overflow-x-clip bg-[#f8fafc] text-[#122033] shadow-[0_0_32px_rgba(9,32,68,0.06)]">
      <div
        className={`min-w-0 w-full flex-1 ${hideNav ? "pb-[env(safe-area-inset-bottom)]" : "pb-[calc(4.75rem+env(safe-area-inset-bottom))]"}`}
      >
        {children}
      </div>
      {hideNav ? null : (
      <nav className="fixed bottom-0 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t border-[#e3eaf0] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <ul className="grid grid-cols-4">
          {items.map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className="block active:bg-[#f8fafc]"
                >
                  <NavTabContent icon={item.icon} label={item.label} active={active} />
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
      className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
        highlighted ? "text-[#092044]" : "text-[#64748b]"
      } ${pending ? "opacity-75" : ""}`}
    >
      {highlighted ? (
        <span
          aria-hidden="true"
          className="absolute top-0 h-0.5 w-8 rounded-full bg-[#c89516]"
        />
      ) : null}
      <NavIcon name={icon} active={highlighted} />
      {label}
    </span>
  );
}

export function NavIcon({ name, active }: { name: IconName; active: boolean }) {
  const stroke = active ? "#092044" : "#64748b";
  const common = {
    width: 22,
    height: 22,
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
