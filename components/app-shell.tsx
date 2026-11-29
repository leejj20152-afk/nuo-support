"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const items = [
  { href: "/", label: "홈", icon: "home" },
  { href: "/jobs", label: "의뢰", icon: "list" },
  { href: "/jobs/new", label: "등록", icon: "plus" },
  { href: "/me", label: "내 정보", icon: "user" },
] as const;

type IconName = (typeof items)[number]["icon"];

function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/jobs/new") return pathname.startsWith("/jobs/new");
  if (href === "/jobs") return pathname === "/jobs" || /^\/jobs\/[^/]+$/.test(pathname);
  return pathname === href;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isDarkSurface =
    pathname === "/" || (pathname.startsWith("/ads/") && !pathname.startsWith("/ads/manage"));

  return (
    <div
      className={`mx-auto flex min-h-dvh w-full max-w-md flex-col shadow-[0_0_40px_rgba(18,32,51,0.14)] transition-colors ${
        isDarkSurface ? "bg-[#07111f] text-slate-100" : "bg-paper text-ink"
      }`}
    >
      <div className="flex-1 pb-[calc(4.75rem+env(safe-area-inset-bottom))]">{children}</div>
      <nav
        className={`fixed bottom-0 left-1/2 z-30 w-full max-w-md -translate-x-1/2 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur ${
          isDarkSurface
            ? "border-white/10 bg-[#081527]/95"
            : "border-line bg-white/95"
        }`}
      >
        <ul className="grid grid-cols-4">
          {items.map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className={isDarkSurface ? "block active:bg-white/5" : "block active:bg-paper/60"}
                >
                  <NavTabContent icon={item.icon} label={item.label} active={active} dark={isDarkSurface} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function NavTabContent({
  icon,
  label,
  active,
  dark,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  dark: boolean;
}) {
  const { pending } = useLinkStatus();
  const highlighted = active || pending;

  return (
    <span
      className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
        dark
          ? highlighted
            ? "text-sky-300"
            : "text-slate-400"
          : highlighted
            ? "text-navy"
            : "text-mute"
      } ${pending ? "opacity-75" : ""}`}
    >
      <NavIcon name={icon} active={highlighted} dark={dark} />
      {label}
    </span>
  );
}

function NavIcon({ name, active, dark }: { name: IconName; active: boolean; dark: boolean }) {
  const stroke = dark
    ? active
      ? "#7dd3fc"
      : "#94a3b8"
    : active
      ? "#0c3b5e"
      : "#5c6d7e";
  const plusFill = dark ? "#0ea5e9" : "#0c3b5e";
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke, strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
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
  if (name === "plus") {
    return (
      <svg {...common} aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="5" fill={active ? plusFill : "none"} stroke={active ? plusFill : stroke} />
        <path d="M12 8v8M8 12h8" stroke={active ? "#fff" : stroke} />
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
