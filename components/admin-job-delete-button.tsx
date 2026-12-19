"use client";

import { useState, useTransition } from "react";
import { adminDeleteJob } from "@/app/actions/admin";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { inputClass } from "@/components/ui";
import { ADMIN_JOB_DELETE_CONFIRM_TEXT } from "@/lib/admin-constants";

export function AdminJobDeleteButton({
  jobId,
  jobLabel,
  onDeleted,
  size = "sm",
}: {
  jobId: string;
  jobLabel: string;
  onDeleted: () => void;
  size?: "sm" | "lg";
}) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useBodyScrollLock(open);

  const canSubmit = confirmText.trim() === ADMIN_JOB_DELETE_CONFIRM_TEXT && !pending;

  function close() {
    if (pending) return;
    setOpen(false);
    setConfirmText("");
    setReason("");
    setError("");
  }

  function submit() {
    if (!canSubmit) return;
    setError("");
    startTransition(async () => {
      const result = await adminDeleteJob(jobId, confirmText, reason);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setOpen(false);
      onDeleted();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          size === "lg"
            ? "flex h-12 w-full items-center justify-center rounded-xl border border-[#f1c4c0] bg-[#fef5f4] text-sm font-extrabold text-[#b42318] active:bg-[#fde8e6]"
            : "inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-2.5 text-[11.5px] font-bold text-[#b42318] transition hover:bg-[#fde8e6] active:scale-[0.98]"
        }
      >
        {size === "lg" ? "관리자 영구삭제" : "영구삭제"}
      </button>

      {open ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
            <div
              aria-hidden="true"
              onClick={close}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/45 backdrop-blur-[1px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-job-delete-title"
              className="pointer-events-auto relative z-10 max-h-[86dvh] w-full max-w-md overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y rounded-2xl border border-[#e3eaf0] bg-white p-6 shadow-2xl"
            >
            <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">관리자 전용</p>
            <h2 id="admin-job-delete-title" className="mt-1.5 text-lg font-extrabold text-[#092044]">
              의뢰 영구삭제
            </h2>
            <p className="mt-2 truncate text-sm font-bold text-[#122033]">{jobLabel}</p>
            <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
              상태와 관계없이 의뢰와 작업희망·별점 기록이 즉시 삭제되며 되돌릴 수 없습니다.
              삭제 시점의 의뢰 내용은 관리자 감사 기록에 보관됩니다.
            </p>

            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-bold text-[#092044]">삭제 사유 (선택)</span>
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value.slice(0, 300))}
                placeholder="예: 중복 등록, 허위 의뢰"
                className={inputClass}
              />
            </label>
            <label className="mt-3 block">
              <span className="mb-1.5 block text-sm font-bold text-[#092044]">
                확인을 위해 &lsquo;{ADMIN_JOB_DELETE_CONFIRM_TEXT}&rsquo;를 입력해 주세요
              </span>
              <input
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                placeholder={ADMIN_JOB_DELETE_CONFIRM_TEXT}
                autoComplete="off"
                className={inputClass}
              />
            </label>

            {error ? (
              <p role="alert" className="mt-3 rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2 text-xs font-semibold text-[#b42318]">
                {error}
              </p>
            ) : null}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={close}
                className="flex h-12 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#122033] active:bg-[#f8fafc] disabled:opacity-50"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={submit}
                className="flex h-12 items-center justify-center rounded-xl bg-[#b42318] text-sm font-extrabold text-white active:bg-[#912018] disabled:opacity-40"
              >
                {pending ? "삭제 중..." : "영구삭제"}
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
