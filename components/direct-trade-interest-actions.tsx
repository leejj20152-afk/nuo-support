"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  applyDirectTradeInterest,
  cancelDirectTradeInterest,
} from "@/app/actions/direct-trade-interests";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { ConfirmModal, Notice } from "@/components/ui";
import { DIRECT_TRADE_INTEREST_NOTE_MAX } from "@/lib/direct-trade-interests";

export function DirectTradeInterestActions({
  postId,
  applied,
  isLoggedIn,
  approved,
  memberStatus,
}: {
  postId: string;
  applied: boolean;
  isLoggedIn: boolean;
  approved: boolean;
  memberStatus: string | null;
}) {
  const router = useRouter();
  const [applyOpen, setApplyOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [note, setNote] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useBodyScrollLock(applyOpen);

  function handleApply() {
    if (pending) return;
    setErrorMessage(null);
    startTransition(async () => {
      const result = await applyDirectTradeInterest({ postId, note });
      if (!result.ok) {
        setErrorMessage(result.message);
        return;
      }
      setApplyOpen(false);
      setNote("");
      router.refresh();
    });
  }

  function handleCancel() {
    if (pending) return;
    startTransition(async () => {
      const result = await cancelDirectTradeInterest(postId);
      if (!result.ok) {
        setErrorMessage(result.message);
        setCancelOpen(false);
        return;
      }
      setCancelOpen(false);
      router.refresh();
    });
  }

  if (!isLoggedIn) {
    return (
      <Link
        href={`/login?next=/market-direct/${postId}`}
        prefetch
        className="flex h-12 items-center justify-center rounded-xl bg-[#c89516] text-sm font-extrabold text-[#092044] active:bg-[#b78612]"
      >
        구매희망 신청
      </Link>
    );
  }

  if (!approved) {
    return (
      <p className="break-keep text-xs leading-5 text-[#5c6d7e]">
        {memberStatus === "rejected"
          ? "가입 신청이 거절된 계정은 구매희망을 신청할 수 없습니다."
          : "승인된 회원만 구매희망을 신청할 수 있습니다."}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {errorMessage ? <Notice tone="danger">{errorMessage}</Notice> : null}
      {applied ? (
        <button
          type="button"
          onClick={() => setCancelOpen(true)}
          className="flex h-12 w-full items-center justify-center rounded-xl border border-[#c89516] bg-[#fdf8ed] text-sm font-extrabold text-[#092044] active:bg-[#f8edd4]"
        >
          구매희망 신청완료
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setApplyOpen(true);
          }}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-[#c89516] text-sm font-extrabold text-[#092044] shadow-[0_2px_8px_rgba(200,149,22,0.28)] active:bg-[#b78612]"
        >
          구매희망 신청
        </button>
      )}

      {applyOpen ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pending) setApplyOpen(false);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/55 backdrop-blur-[1px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="direct-trade-interest-apply-title"
              className="pointer-events-auto relative z-10 w-full max-w-md rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-2xl"
            >
              <h2
                id="direct-trade-interest-apply-title"
                className="text-base font-extrabold text-[#092044]"
              >
                구매희망 신청
              </h2>
              <p className="mt-2 break-keep text-sm leading-6 text-[#334155]">
                구매희망을 남기면 판매자에게 알림이 전송되며, 판매자가 확인 후 직접 연락드립니다.
              </p>
              <label className="mt-3 block">
                <span className="mb-1.5 block text-xs font-bold text-[#092044]">
                  희망 수량 또는 간단 메모 (선택)
                </span>
                <input
                  type="text"
                  maxLength={DIRECT_TRADE_INTEREST_NOTE_MAX}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="예: 2대 구매 희망합니다"
                  className="h-11 w-full rounded-xl border border-[#dfe6ee] bg-white px-3 text-sm text-[#122033] outline-none focus:border-[#092044]"
                />
              </label>
              {errorMessage ? (
                <div className="mt-2">
                  <Notice tone="danger">{errorMessage}</Notice>
                </div>
              ) : null}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setApplyOpen(false)}
                  className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] text-sm font-bold text-[#5c6d7e] disabled:opacity-50"
                >
                  닫기
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleApply}
                  className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white disabled:opacity-50"
                >
                  {pending ? "신청 중..." : "신청하기"}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {cancelOpen ? (
        <ConfirmModal
          title="구매희망 신청 취소"
          body="이 물품에 남긴 구매희망 신청을 취소하시겠습니까?"
          confirmLabel="신청 취소"
          cancelLabel="유지"
          danger
          pending={pending}
          onConfirm={handleCancel}
          onCancel={() => setCancelOpen(false)}
        />
      ) : null}
    </div>
  );
}
