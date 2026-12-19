"use client";

import { useEffect, useState } from "react";
import { DirectTradeBuyerPicker } from "@/components/direct-trade-buyer-picker";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import {
  DIRECT_TRADE_AUTO_RATING_NOTICE,
  DIRECT_TRADE_RETENTION_NOTICE,
} from "@/lib/direct-trade";
import type { DirectTradeBuyerCandidate } from "@/lib/direct-trade-ratings";

export function DirectTradeSoldConfirmModal({
  postId,
  recommendations = [],
  pending = false,
  onConfirm,
  onCancel,
}: {
  postId: string;
  recommendations?: DirectTradeBuyerCandidate[];
  pending?: boolean;
  onConfirm: (buyerId: string | null) => void;
  onCancel: () => void;
}) {
  const [selected, setSelected] = useState<DirectTradeBuyerCandidate | null>(null);
  useBodyScrollLock(true);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) {
        onCancel();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [pending, onCancel]);

  return (
    <ModalPortal>
      <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-3.5 pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:px-4 sm:pb-6">
        <div
          aria-hidden="true"
          onClick={() => {
            if (!pending) onCancel();
          }}
          className="pointer-events-auto fixed inset-0 bg-[#092044]/60 backdrop-blur-[2px]"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="direct-trade-sold-modal-title"
          className="pointer-events-auto relative z-10 flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-[0_18px_48px_rgba(9,32,68,0.28)] sm:max-h-[86dvh]"
        >
        <div className="border-b border-[#e8eef3] bg-[#092044] px-4.5 py-4 text-white sm:px-5">
          <p className="border-l-2 border-[#c89516] pl-2 text-[11px] font-extrabold tracking-tight text-[#f5d47a]">
            직거래 완료 전환 안내
          </p>
          <h2
            id="direct-trade-sold-modal-title"
            className="mt-1 break-keep text-[17px] font-extrabold leading-snug text-white sm:text-lg"
          >
            거래완료로 변경하시겠습니까?
          </h2>
          <p className="mt-1 break-keep text-xs leading-5 text-slate-200">
            상태 변경 전 아래 운영·보관 안내를 확인해 주세요.
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y px-4.5 py-4 [-webkit-overflow-scrolling:touch] sm:px-5">
          <DirectTradeBuyerPicker
            postId={postId}
            recommendations={recommendations}
            selected={selected}
            onSelect={setSelected}
            disabled={pending}
          />

          <div className="rounded-xl border border-[#c89516]/45 bg-[#fdf8ed] p-3.5">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#092044] text-[10.5px] font-extrabold text-[#f5d47a]">
                1
              </span>
              <p className="text-[13px] font-extrabold text-[#092044]">
                게시글·거래 내역 별도 캡처본 보관 필수
              </p>
            </div>
            <p className="mt-1.5 break-keep text-xs leading-5 text-[#5a4108]">
              혹시 모를 사고·분쟁에 대비하여 <strong>게시글 본문, 물품 사진, 문의·거래 내역의 별도 화면 캡처본</strong>을 반드시 미리 보관해 주세요.
            </p>
          </div>

          <div className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-3.5">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#092044] text-[10.5px] font-extrabold text-[#f5d47a]">
                2
              </span>
              <p className="text-[13px] font-extrabold text-[#092044]">
                거래완료 후 7일 뒤 자동 영구 삭제
              </p>
            </div>
            <p className="mt-1.5 break-keep text-xs leading-5 text-[#334155]">
              {DIRECT_TRADE_RETENTION_NOTICE} {DIRECT_TRADE_AUTO_RATING_NOTICE}
            </p>
          </div>

          <div className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-3.5">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#092044] text-[10.5px] font-extrabold text-[#f5d47a]">
                3
              </span>
              <p className="text-[13px] font-extrabold text-[#092044]">
                직거래 당사자 간 거래 책임 및 면책 고지
              </p>
            </div>
            <p className="mt-1.5 break-keep text-xs leading-5 text-[#334155]">
              본 앱(<strong className="text-[#092044]">누오서포트</strong>)은 회원 간 자율 직거래 장터 공간만 제공하며,{" "}
              <strong className="text-[#092044]">당사자 간 직거래 사고·분쟁·물품 하자에 대해 책임을 지지 않습니다.</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-[0.82fr_1.18fr] gap-2 border-t border-[#e8eef3] bg-white px-4.5 py-3.5 sm:px-5">
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="flex h-11.5 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white px-3 text-[13.5px] font-bold whitespace-nowrap text-[#334155] transition active:bg-[#f8fafc] disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => onConfirm(selected?.id ?? null)}
            className="flex h-11.5 items-center justify-center rounded-xl border border-[#c89516]/80 bg-[#092044] px-3 text-[13.5px] font-extrabold whitespace-nowrap text-white shadow-[0_3px_10px_rgba(9,32,68,0.18)] transition active:bg-[#123163] disabled:opacity-50"
          >
            {pending ? "처리 중..." : "확인 후 거래완료"}
          </button>
        </div>
        </div>
      </div>
    </ModalPortal>
  );
}
