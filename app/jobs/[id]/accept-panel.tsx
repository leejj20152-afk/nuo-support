"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptJob, applyForJob } from "@/app/actions/jobs";
import { Modal, PrimaryButton } from "@/components/ui";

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
  const [title, setTitle] = useState(initialMessage ? "수락 마감" : "");
  const [pendingAccept, startAcceptTransition] = useTransition();
  const [pendingApply, startApplyTransition] = useTransition();

  return (
    <>
      {canAccept ? (
        <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-20 w-full max-w-md -translate-x-1/2 px-4">
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#dfe6ee] bg-white/95 p-2 shadow-[0_6px_24px_rgba(9,32,68,0.12)] backdrop-blur">
            {applied ? (
              <span className="flex h-12 items-center justify-center rounded-xl border border-[#bfe3dc] bg-[#f2fbf9] text-sm font-extrabold text-[#0f6b63]">
                작업희망 완료
              </span>
            ) : (
              <button
                type="button"
                disabled={pendingApply || pendingAccept}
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
                className="flex h-12 items-center justify-center rounded-xl border border-[#092044] bg-white text-sm font-extrabold text-[#092044] transition active:bg-[#f8fafc] disabled:opacity-50"
              >
                {pendingApply ? "접수 중..." : "작업희망 신청"}
              </button>
            )}

            <PrimaryButton
              type="button"
              pending={pendingAccept}
              disabled={pendingApply}
              onClick={() => {
                startAcceptTransition(async () => {
                  const result = await acceptJob(jobId);
                  if (!result.ok && result.code === "already_matched") {
                    setTitle("수락 마감");
                    setMessage(result.message);
                    router.refresh();
                    return;
                  }
                  if (!result.ok) {
                    setTitle("수락할 수 없습니다");
                    setMessage(result.message);
                    return;
                  }
                  setMessage(null);
                  router.refresh();
                });
              }}
            >
              즉시 수락하기
            </PrimaryButton>
          </div>
        </div>
      ) : null}
      {message ? (
        <Modal title={title || "안내"} body={message} onClose={() => setMessage(null)} />
      ) : null}
    </>
  );
}
