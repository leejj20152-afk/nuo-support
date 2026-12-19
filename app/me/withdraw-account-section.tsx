"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { withdrawMyAccount } from "@/app/actions/auth";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";

export function WithdrawAccountSection() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useBodyScrollLock(open);

  const canSubmit = agreed && confirmText.trim() === "회원탈퇴" && !pending;

  function resetAndClose() {
    if (pending) return;
    setOpen(false);
    setAgreed(false);
    setConfirmText("");
    setReason("");
    setError("");
  }

  function handleWithdraw() {
    if (!canSubmit) return;
    setError("");
    startTransition(async () => {
      const result = await withdrawMyAccount({
        confirmText,
        reason,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.replace("/login?withdrawn=1");
      router.refresh();
    });
  }

  return (
    <>
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold text-[#475569]">계정 해지 · 회원 탈퇴</h3>
            <p className="mt-0.5 text-[11px] text-[#64748b]">
              탈퇴 시 푸시 알림 수신 및 활동 대상에서 즉시 제외됩니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 rounded-xl border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2 text-xs font-bold text-[#b42318] transition hover:bg-[#fde8e6]"
          >
            회원 탈퇴
          </button>
        </div>
      </section>

      {open ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center px-4 py-6">
            <div
              aria-hidden="true"
              onClick={resetAndClose}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="회원 탈퇴 확인"
              className="pointer-events-auto relative z-10 max-h-[86dvh] w-full max-w-md overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y rounded-2xl border border-[#dfe6ee] bg-white p-5 shadow-2xl"
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold text-[#b42318]">계정 영구 해지 안내</p>
                <h3 className="mt-0.5 text-lg font-extrabold text-[#092044]">
                  정말 회원 탈퇴를 진행하시겠습니까?
                </h3>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={resetAndClose}
                className="rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-1 text-xs font-bold text-[#5c6d7e]"
              >
                닫기
              </button>
            </div>

            <ul className="mt-3.5 space-y-2 rounded-xl border border-[#f1c4c0] bg-[#fef8f7] p-3.5 text-xs leading-5 text-[#334155]">
              <li>
                • 탈퇴 즉시 <strong className="font-bold text-[#092044]">푸시 알림 수신 대상 및 작업희망·매칭 대상</strong>에서 완전히 제외됩니다.
              </li>
              <li>
                • 매칭 전(요청중) 등록 의뢰 및 대기 중 작업희망 신청은 자동 정리되며, 이미 매칭·완료된 거래 및 정산·분쟁 증빙 이력은 외래키 훼손 없이 <strong className="font-bold text-[#092044]">탈퇴회원</strong>으로 안전하게 보존됩니다.
              </li>
              <li>
                • 제출된 증명사진·로고 원본 파일은 스토리지에서 즉시 파기됩니다.
              </li>
            </ul>

            <div className="mt-3.5 space-y-3">
              <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-[#092044]">
                <input
                  type="checkbox"
                  checked={agreed}
                  disabled={pending}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#b42318]"
                />
                <span>위 안내 사항(계정 비활성화 및 푸시 알림 수신 중단)을 모두 확인했으며 동의합니다.</span>
              </label>

              <div>
                <label className="block text-xs font-bold text-[#092044]">
                  확인 문구 입력 (<span className="text-[#b42318]">회원탈퇴</span> 입력)
                </label>
                <input
                  type="text"
                  value={confirmText}
                  disabled={pending}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="회원탈퇴"
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#cfd8e3] bg-white px-3.5 text-sm font-semibold text-[#092044] outline-none focus:border-[#b42318]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5c6d7e]">
                  탈퇴 사유 (선택)
                </label>
                <input
                  type="text"
                  value={reason}
                  disabled={pending}
                  maxLength={120}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="서비스 개선을 위한 사유를 남겨주실 수 있습니다 (선택)"
                  className="mt-1 h-10 w-full rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 text-xs text-[#092044] outline-none focus:border-[#092044]"
                />
              </div>
            </div>

            {error ? (
              <p className="mt-3 text-xs font-bold text-[#b42318]">{error}</p>
            ) : null}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={resetAndClose}
                className="h-11 rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044]"
              >
                취소
              </button>
              <button
                type="button"
                disabled={!canSubmit}
                onClick={handleWithdraw}
                className="h-11 rounded-xl bg-[#b42318] text-sm font-extrabold text-white transition active:bg-[#912018] disabled:cursor-not-allowed disabled:bg-[#e2e8f0] disabled:text-[#94a3b8]"
              >
                {pending ? "탈퇴 처리 중..." : "회원 탈퇴 확정"}
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}
    </>
  );
}
