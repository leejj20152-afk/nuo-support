"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { JobForm } from "@/app/jobs/new/job-form";
import { Modal } from "@/components/ui";
import { REQUEST_SUBMISSION_LOCKED_MESSAGE } from "@/lib/request-lock";
import type { MemberStatus } from "@/lib/types";

export function JobCreateTrigger({
  isLoggedIn,
  approved,
  isAdmin = false,
  submissionLocked = false,
  memberStatus,
  initialOpen = false,
  floating = false,
}: {
  isLoggedIn: boolean;
  approved: boolean;
  isAdmin?: boolean;
  submissionLocked?: boolean;
  memberStatus: MemberStatus | null;
  initialOpen?: boolean;
  floating?: boolean;
}) {
  const router = useRouter();
  const lockedForMember = submissionLocked && !isAdmin;
  const [open, setOpen] = useState(initialOpen && isLoggedIn && approved && !lockedForMember);
  const [gateModal, setGateModal] = useState<"approval" | "locked" | null>(
    initialOpen && isLoggedIn && approved && lockedForMember ? "locked" : null,
  );

  function handleClose() {
    setOpen(false);
    if (typeof window !== "undefined" && window.location.search.includes("compose")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("compose");
      window.history.replaceState(null, "", url.pathname + (url.search ? url.search : ""));
    }
  }

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleOpenClick() {
    if (!isLoggedIn) {
      router.push("/login?next=/jobs?compose=1");
      return;
    }
    if (!approved) {
      setGateModal("approval");
      return;
    }
    if (lockedForMember) {
      setGateModal("locked");
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpenClick}
        className={
          floating
            ? "pointer-events-auto relative z-20 inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#c89516]/85 bg-[#092044] px-4 text-[13px] font-extrabold whitespace-nowrap text-white shadow-[0_6px_18px_rgba(9,32,68,0.26)] transition hover:bg-[#123163] active:scale-[0.98]"
            : "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#c89516]/75 bg-[#092044] px-3.5 text-xs font-extrabold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(9,32,68,0.16)] transition active:bg-[#123163]"
        }
      >
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="#f5d47a"
          strokeWidth={2.4}
          className="h-3.5 w-3.5 shrink-0"
          aria-hidden="true"
        >
          <path strokeLinecap="round" d="M10 4v12M4 10h12" />
        </svg>
        <span>의뢰등록</span>
      </button>

      {gateModal ? (
        <Modal
          title={gateModal === "locked" ? "의뢰 등록 안내" : "의뢰등록 권한 안내"}
          body={
            gateModal === "locked"
              ? REQUEST_SUBMISSION_LOCKED_MESSAGE
              : memberStatus === "rejected"
                ? "가입 신청이 거절된 계정입니다. 내 정보에서 상태를 확인해 주세요."
                : "관리자 승인 완료 후 의뢰서를 작성·등록할 수 있습니다."
          }
          actionLabel="확인"
          onClose={() => setGateModal(null)}
        />
      ) : null}

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="새 현장 의뢰서 작성"
          onClick={handleClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#092044]/65 backdrop-blur-[2px] sm:items-center sm:px-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
              <div>
                <p className="text-[11px] font-extrabold tracking-tight text-[#c89516]">
                  NUO SUPPORT · 새 의뢰서 작성
                </p>
                <h2 className="mt-0.5 text-base font-extrabold text-[#092044]">
                  현장 출동 의뢰등록
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] hover:text-[#092044]"
              >
                닫기
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pb-4">
              <JobForm onSubmitted={handleClose} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
