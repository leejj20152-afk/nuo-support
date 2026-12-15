"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyForJob, cancelJobApplication } from "@/app/actions/jobs";
import { ConfirmModal, Modal } from "@/components/ui";

export function AcceptPanel({
  jobId,
  initialMessage,
  canAccept = true,
  initialApplied = false,
}: {
  jobId: string;
  initialMessage: string | null;
  canAccept?: boolean;
  initialApplied?: boolean;
}) {
  const router = useRouter();
  const [applied, setApplied] = useState(initialApplied);
  const [message, setMessage] = useState(initialMessage);
  const [title, setTitle] = useState(initialMessage ? "매칭 마감" : "");
  const [pendingApply, startApplyTransition] = useTransition();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pendingCancel, startCancelTransition] = useTransition();

  return (
    <>
      {canAccept ? (
        <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-20 w-full max-w-md -translate-x-1/2 px-4">
          <div className="rounded-2xl border border-[#dfe6ee] bg-white/95 p-2 shadow-[0_6px_24px_rgba(9,32,68,0.12)] backdrop-blur">
            {applied ? (
              <div className="flex items-stretch gap-2">
                <span className="flex h-12 min-w-0 flex-1 items-center justify-center rounded-xl border border-[#bfe3dc] bg-[#f2fbf9] px-2 text-center text-[13px] font-extrabold leading-tight text-[#0f6b63]">
                  작업희망 완료 · 의뢰자 선택 대기 중
                </span>
                <button
                  type="button"
                  disabled={pendingCancel}
                  onClick={() => setConfirmCancel(true)}
                  className="flex h-12 shrink-0 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white px-3.5 text-[13px] font-bold text-[#b42318] active:bg-[#fef5f4] disabled:opacity-50"
                >
                  지원 취소
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={pendingApply}
                onClick={() => {
                  startApplyTransition(async () => {
                    const result = await applyForJob(jobId);
                    if (!result.ok) {
                      if (result.code === "requester_cannot_apply") {
                        setTitle("작업희망 불가 안내");
                        setMessage("의뢰자는 작업을 희망할 수 없습니다.");
                        return;
                      }
                      setTitle("안내");
                      setMessage(result.message);
                      return;
                    }
                    setApplied(true);
                    setTitle("작업희망 접수");
                    setMessage(result.message);
                    router.refresh();
                  });
                }}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white transition active:bg-[#123163] disabled:opacity-50"
              >
                {pendingApply ? "접수 중..." : "작업희망 신청"}
              </button>
            )}
          </div>
        </div>
      ) : null}
      {confirmCancel ? (
        <ConfirmModal
          title="작업희망 취소"
          body={"작업희망을 취소하시겠습니까?\n\n취소하면 의뢰자의 선택 리스트에서 빠지며, 의뢰가 모집 중인 동안에는 다시 신청할 수 있습니다."}
          confirmLabel="작업희망 취소하기"
          cancelLabel="닫기"
          danger
          pending={pendingCancel}
          onCancel={() => setConfirmCancel(false)}
          onConfirm={() => {
            startCancelTransition(async () => {
              const result = await cancelJobApplication(jobId);
              setConfirmCancel(false);
              if (!result.ok) {
                setTitle("작업희망 취소 안내");
                setMessage(result.message);
                router.refresh();
                return;
              }
              setApplied(false);
              setTitle("작업희망 취소");
              setMessage(result.message);
              router.refresh();
            });
          }}
        />
      ) : null}
      {message ? (
        <Modal title={title || "안내"} body={message} onClose={() => setMessage(null)} />
      ) : null}
    </>
  );
}
