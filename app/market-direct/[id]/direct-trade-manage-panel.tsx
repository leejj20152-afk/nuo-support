"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  deleteDirectTradePost,
  updateDirectTradeStatus,
} from "@/app/actions/direct-trade";
import { DirectTradeForm } from "@/components/direct-trade-form";
import { DirectTradeSoldConfirmModal } from "@/components/direct-trade-sold-confirm-modal";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";
import { ConfirmModal, Modal } from "@/components/ui";
import {
  DIRECT_TRADE_SOLD_RETENTION_DAYS,
  DIRECT_TRADE_STATUSES,
  directTradeStatusLabel,
  type DirectTradeDetail,
  type DirectTradeStatus,
} from "@/lib/direct-trade";
import { formatDateDot } from "@/lib/format";

export function DirectTradeManagePanel({
  post,
  isSeller,
  initialEditOpen = false,
}: {
  post: DirectTradeDetail;
  isSeller: boolean;
  initialEditOpen?: boolean;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(initialEditOpen);
  const [confirmSoldOpen, setConfirmSoldOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [alertModal, setAlertModal] = useState<string | null>(null);
  const [pendingStatus, startStatusTransition] = useTransition();
  const [pendingDelete, startDeleteTransition] = useTransition();

  useBodyScrollLock(editOpen);

  useEffect(() => {
    if (!editOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEditOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [editOpen]);

  function executeStatusUpdate(nextStatus: DirectTradeStatus, onDone?: () => void) {
    startStatusTransition(async () => {
      const result = await updateDirectTradeStatus({
        postId: post.id,
        status: nextStatus,
      });
      if (!result.ok) {
        onDone?.();
        setAlertModal(result.message);
        return;
      }
      onDone?.();
      router.refresh();
    });
  }

  function handleStatusChange(nextStatus: DirectTradeStatus) {
    if (nextStatus === post.status || pendingStatus) return;
    if (nextStatus === "sold") {
      setConfirmSoldOpen(true);
      return;
    }
    executeStatusUpdate(nextStatus);
  }

  function handleConfirmSold() {
    if (pendingStatus) return;
    executeStatusUpdate("sold", () => setConfirmSoldOpen(false));
  }

  function handleConfirmDelete() {
    startDeleteTransition(async () => {
      const result = await deleteDirectTradePost(post.id);
      if (!result.ok) {
        setConfirmDeleteOpen(false);
        setAlertModal(result.message);
        return;
      }
      setConfirmDeleteOpen(false);
      router.replace("/market-direct");
      router.refresh();
    });
  }

  return (
    <>
      <section className="rounded-2xl border border-[#092044]/20 bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            {isSeller ? "판매자 물품 관리" : "관리자 게시글 관리"}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[#092044]/30 bg-white px-3 text-xs font-extrabold text-[#092044] transition hover:border-[#092044] active:bg-slate-100"
            >
              수정
            </button>
            <button
              type="button"
              disabled={pendingDelete}
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-2.5 text-xs font-bold text-[#b42318] active:bg-[#fde8e6] disabled:opacity-50"
            >
              삭제
            </button>
          </div>
        </div>

        <div className="mt-3">
          <p className="mb-1.5 text-[11.5px] font-semibold text-[#5c6d7e]">
            거래 상태 변경
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {DIRECT_TRADE_STATUSES.map((statusOption) => {
              const active = post.status === statusOption;
              return (
                <button
                  key={statusOption}
                  type="button"
                  disabled={pendingStatus}
                  aria-pressed={active}
                  onClick={() => handleStatusChange(statusOption)}
                  className={`flex h-10 items-center justify-center rounded-xl border text-xs font-extrabold transition-colors disabled:opacity-50 ${
                    active
                      ? statusOption === "selling"
                        ? "border-[#092044] bg-[#092044] text-white"
                        : statusOption === "reserved"
                          ? "border-[#c89516] bg-[#c89516] text-[#092044]"
                          : "border-slate-600 bg-slate-600 text-white"
                      : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569] hover:border-[#cbd5e1]"
                  }`}
                >
                  {directTradeStatusLabel(statusOption)}
                </button>
              );
            })}
          </div>

          {post.status === "sold" ? (
            <p className="mt-2.5 break-keep rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3 py-2 text-[11.5px] leading-4.5 text-[#7a5608]">
              {post.completedAt ? `거래완료일 ${formatDateDot(post.completedAt)} · ` : ""}
              거래완료 후 3개월({DIRECT_TRADE_SOLD_RETENTION_DAYS}일) 뒤 순차 자동 영구 삭제되므로 필요한 증빙은 별도 캡처본으로 보관해 주세요.
            </p>
          ) : null}
        </div>
      </section>

      {confirmSoldOpen ? (
        <DirectTradeSoldConfirmModal
          pending={pendingStatus}
          onConfirm={handleConfirmSold}
          onCancel={() => setConfirmSoldOpen(false)}
        />
      ) : null}

      {editOpen ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
            <div
              aria-hidden="true"
              onClick={() => setEditOpen(false)}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
            />

            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="direct-trade-edit-title"
              className="pointer-events-auto relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[#dfe6ee] bg-[#f8fafc] shadow-2xl sm:max-h-[88dvh] sm:rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-[#e3eaf0] bg-white px-5 py-4">
                <div>
                  <p className="text-[11px] font-extrabold tracking-tight text-[#c89516]">
                    NUO SUPPORT · 직거래 물품 수정
                  </p>
                  <h2
                    id="direct-trade-edit-title"
                    className="mt-0.5 text-base font-extrabold text-[#092044]"
                  >
                    게시글 내용 수정
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="pointer-events-auto cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-1.5 text-xs font-bold text-[#5c6d7e] transition hover:text-[#092044] active:bg-slate-100"
                >
                  닫기
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y [-webkit-overflow-scrolling:touch]">
                <DirectTradeForm
                  initial={{
                    id: post.id,
                    title: post.title,
                    category: post.category,
                    itemCondition: post.itemCondition,
                    isFree: post.isFree,
                    price: post.price,
                    sido: post.sido,
                    sigungu: post.sigungu,
                    tradeMethod: post.tradeMethod,
                    description: post.description,
                    imageUrls: post.imageUrls,
                  }}
                  onSubmitted={() => {
                    setEditOpen(false);
                    router.refresh();
                  }}
                />
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {confirmDeleteOpen ? (
        <ConfirmModal
          title="직거래 게시글 삭제"
          body={"이 직거래 게시글을 삭제하시겠습니까?\n삭제된 게시글과 문의 내역은 복구할 수 없습니다."}
          confirmLabel="삭제하기"
          cancelLabel="취소"
          danger
          pending={pendingDelete}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmDeleteOpen(false)}
        />
      ) : null}

      {alertModal ? (
        <Modal
          title="안내"
          body={alertModal}
          actionLabel="확인"
          onClose={() => setAlertModal(null)}
        />
      ) : null}
    </>
  );
}
