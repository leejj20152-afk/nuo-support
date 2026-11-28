import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { JobStatus, MemberStatus } from "@/lib/types";
import { jobStatusLabel, memberStatusLabel } from "@/lib/format";

export const inputClass =
  "h-12 w-full rounded-xl border border-line bg-white px-3 text-base text-ink outline-none placeholder:text-mute/70 focus:border-navy focus:ring-2 focus:ring-navy/20";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-mute">{hint}</span> : null}
    </label>
  );
}

export function PrimaryButton({
  children,
  pending,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { pending?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || pending}
      className="flex h-14 w-full items-center justify-center rounded-2xl bg-navy text-[17px] font-bold text-white shadow-[0_8px_20px_rgba(12,59,94,0.22)] active:bg-navy-2 disabled:opacity-50"
    >
      {pending ? "처리 중..." : children}
    </button>
  );
}

export function StatusPill({ status }: { status: MemberStatus | JobStatus }) {
  const label = status === "pending" || status === "approved" || status === "rejected"
    ? memberStatusLabel(status)
    : jobStatusLabel(status);
  const tone =
    status === "approved" || status === "matched" || status === "completed"
      ? "bg-ok/10 text-ok"
      : status === "rejected" || status === "cancelled"
        ? "bg-danger/10 text-danger"
        : status === "pending"
          ? "bg-amber/15 text-amber-2"
          : "bg-navy/10 text-navy";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{label}</span>;
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "ok" | "warn" | "danger";
  children: ReactNode;
}) {
  const toneClass = {
    info: "bg-navy/10 text-navy",
    ok: "bg-ok/10 text-ok",
    warn: "bg-amber/15 text-amber-2",
    danger: "bg-danger/10 text-danger",
  }[tone];
  return <div className={`rounded-2xl px-4 py-3 text-sm leading-6 ${toneClass}`}>{children}</div>;
}

export function Modal({
  title,
  body,
  actionLabel = "확인",
  onClose,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <div role="dialog" aria-modal="true" aria-labelledby="modal-title" className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl">
        <h2 id="modal-title" className="text-xl font-extrabold text-ink">{title}</h2>
        <p className="mt-3 text-base leading-7 text-ink">{body}</p>
        <button
          type="button"
          onClick={onClose}
          className="mt-6 flex h-12 w-full items-center justify-center rounded-2xl bg-navy text-base font-bold text-white"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
}

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="px-5 pb-1 pt-6">
      <p className="text-[11px] font-bold tracking-[0.16em] text-navy">NUO SUPPORT</p>
      <h1 className="mt-1 text-[1.65rem] font-extrabold leading-tight text-ink">{title}</h1>
      {description ? <p className="mt-2 text-sm leading-6 text-mute">{description}</p> : null}
    </header>
  );
}
