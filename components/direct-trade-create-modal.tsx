"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DirectTradeForm } from "@/components/direct-trade-form";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { Modal } from "@/components/ui";
import type { MemberStatus } from "@/lib/types";

export function DirectTradeCreateTrigger({
  isLoggedIn,
  approved,
  memberStatus,
  defaultSido,
  defaultSigungu,
  initialOpen = false,
  floating = false,
}: {
  isLoggedIn: boolean;
  approved: boolean;
  memberStatus: MemberStatus | null;
  defaultSido?: string;
  defaultSigungu?: string;
  initialOpen?: boolean;
  floating?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(initialOpen && isLoggedIn && approved);
  const [gateOpen, setGateOpen] = useState(initialOpen && isLoggedIn && !approved);

  useBodyScrollLock(open);

  function clearComposeParam() {
    if (typeof window !== "undefined" && window.location.search.includes("compose")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("compose");
      window.history.replaceState(null, "", url.pathname + (url.search ? url.search : ""));
    }
  }

  function handleClose() {
    setOpen(false);
    clearComposeParam();
  }

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        clearComposeParam();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleOpenClick() {
    if (!isLoggedIn) {
      router.push(`/login?next=${encodeURIComponent("/market-direct?compose=1")}`);
      return;
    }
    if (!approved) {
      setGateOpen(true);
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
            ? "pointer-events-auto relative z-20 inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#c89516]/85 bg-[#092044] px-4 text-[13px] font-extrabold whitespace-nowrap text-white shadow-[0_6px_18px_rgba(9,32,68,0.26)] transition hover:bg-[#123163] active:scale-[0.98]"
            : "pointer-events-auto inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#c89516]/75 bg-[#092044] px-3.5 text-xs font-extrabold whitespace-nowrap text-white shadow-[0_2px_8px_rgba(9,32,68,0.16)] transition active:bg-[#123163]"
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
        <span>물건 등록</span>
      </button>

      {gateOpen ? (
        <Modal
          title="직거래 등록 권한 안내"
          body={
            memberStatus === "rejected"
              ? "가입 신청이 거절된 계정입니다. 내 정보에서 계정 상태를 확인해 주세요."
              : "관리자 승인이 완료된 회원만 직거래 물건을 등록할 수 있습니다."
          }
          actionLabel="확인"
          onClose={() => {
            setGateOpen(false);
            clearComposeParam();
          }}
        />
      ) : null}

      {open ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
            {/* 백드롭과 모달 카드를 형제 요소로 완전히 분리하여 카드 내부 터치·클릭 가로채기 원천 차단 */}
            <div
              aria-hidden="true"
              onClick={handleClose}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="direct-trade-create-title"
              className="pointer-events-auto relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:max-h-[88dvh] sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
                <div>
                  <p className="text-[11px] font-extrabold tracking-tight text-[#c89516]">
                    NUO SUPPORT · 회원 직거래 장터
                  </p>
                  <h2
                    id="direct-trade-create-title"
                    className="mt-0.5 text-base font-extrabold text-[#092044]"
                  >
                    직거래 물건 등록
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  className="pointer-events-auto cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044] active:bg-slate-100"
                >
                  닫기
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y [-webkit-overflow-scrolling:touch]">
                <DirectTradeForm
                  defaultSido={defaultSido}
                  defaultSigungu={defaultSigungu}
                  onSubmitted={(newId) => {
                    handleClose();
                    router.push(`/market-direct/${newId}`);
                  }}
                />
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
