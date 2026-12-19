import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ModalPortal } from "@/components/modal-portal";
import type { JobStatus, MemberStatus } from "@/lib/types";
import { jobStatusLabel, memberStatusLabel } from "@/lib/format";

export const inputClass =
  "h-12 w-full rounded-xl border border-[#dfe6ee] bg-white px-3.5 text-base text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12";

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
      <span className="mb-1.5 block text-sm font-bold text-[#092044]">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-xs leading-5 text-[#5c6d7e]">{hint}</span> : null}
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
      className="flex h-13 w-full items-center justify-center rounded-xl bg-[#092044] text-base font-extrabold text-white shadow-[0_4px_14px_rgba(9,32,68,0.14)] transition active:bg-[#123163] disabled:opacity-50"
    >
      {pending ? "처리 중..." : children}
    </button>
  );
}

export function StatusPill({
  status,
  compact = false,
}: {
  status: MemberStatus | JobStatus;
  compact?: boolean;
}) {
  const label =
    status === "pending" || status === "approved" || status === "rejected"
      ? memberStatusLabel(status)
      : jobStatusLabel(status);
  const tone =
    status === "approved"
      ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
      : status === "rejected"
        ? "border border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]"
        : status === "pending"
          ? "border border-[#c89516]/40 bg-[#fdf8ed] text-[#7a5608]"
          : status === "open"
            ? "border border-amber-300 bg-amber-50 text-amber-800"
            : status === "matched"
              ? "border border-red-200 bg-red-50 text-red-700"
              : status === "completed"
                ? "border border-slate-300 bg-slate-100 text-slate-600"
                : "border border-slate-200 bg-slate-50 text-slate-500";
  const sizeClass = compact ? "px-2 py-0.5 text-[11px] leading-none" : "px-2.5 py-0.5 text-xs";
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-bold ${sizeClass} ${tone}`}>
      {label}
    </span>
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "ok" | "warn" | "danger";
  children: ReactNode;
}) {
  const toneClass = {
    info: "border border-[#dfe6ee] bg-white text-[#122033]",
    ok: "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]",
    warn: "border border-[#c89516]/40 bg-[#fdf8ed] text-[#7a5608]",
    danger: "border border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]",
  }[tone];
  return (
    <div className={`rounded-2xl px-4 py-3 text-sm font-medium leading-6 shadow-[0_1px_4px_rgba(9,32,68,0.03)] ${toneClass}`}>
      {children}
    </div>
  );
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
    <ModalPortal>
      <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
        <div
          aria-hidden="true"
          onClick={onClose}
          className="pointer-events-auto fixed inset-0 bg-[#092044]/50 backdrop-blur-[1px]"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
          className="pointer-events-auto relative z-10 w-full max-w-md rounded-2xl border border-[#e3eaf0] bg-white p-6 shadow-2xl"
        >
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">안내</p>
          <h2 id="modal-title" className="mt-1.5 text-lg font-extrabold text-[#092044]">
            {title}
          </h2>
          <p className="mt-2.5 max-h-[55dvh] overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y text-sm leading-6 text-[#122033]">
            {body}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="pointer-events-auto mt-5 flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white transition hover:bg-[#123163] active:scale-[0.99] active:bg-[#123163]"
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}

export function ConfirmModal({
  title,
  body,
  confirmLabel = "확인",
  cancelLabel = "닫기",
  danger = false,
  pending = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalPortal>
      <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
        <div
          aria-hidden="true"
          onClick={() => {
            if (!pending) onCancel();
          }}
          className="pointer-events-auto fixed inset-0 bg-[#092044]/50 backdrop-blur-[1px]"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          className="pointer-events-auto relative z-10 w-full max-w-md rounded-2xl border border-[#e3eaf0] bg-white p-6 shadow-2xl"
        >
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">확인</p>
          <h2 id="confirm-modal-title" className="mt-1.5 text-lg font-extrabold text-[#092044]">
            {title}
          </h2>
          <p className="mt-2.5 max-h-[55dvh] overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y whitespace-pre-line text-sm leading-6 text-[#122033]">
            {body}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={onCancel}
              className="pointer-events-auto flex h-12 cursor-pointer items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#122033] active:bg-[#f8fafc] disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={onConfirm}
              className={`pointer-events-auto flex h-12 cursor-pointer items-center justify-center rounded-xl text-sm font-extrabold text-white disabled:opacity-50 ${
                danger
                  ? "bg-[#b42318] active:bg-[#912018]"
                  : "bg-[#092044] active:bg-[#123163]"
              }`}
            >
              {pending ? "처리 중..." : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="border-b border-[#e5ebf1] bg-white px-5 py-4">
      <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
        누오서포트
      </p>
      <h1 className="mt-1.5 text-[1.45rem] font-extrabold leading-tight tracking-tight text-[#092044]">
        {title}
      </h1>
      {description ? <p className="mt-1.5 text-xs leading-5 text-[#5c6d7e]">{description}</p> : null}
    </header>
  );
}
