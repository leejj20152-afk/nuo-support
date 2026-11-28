"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { acceptJob } from "@/app/actions/jobs";
import { Modal, PrimaryButton } from "@/components/ui";

export function AcceptPanel({
  jobId,
  initialMessage,
  canAccept = true,
}: {
  jobId: string;
  initialMessage: string | null;
  canAccept?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState(initialMessage);
  const [title, setTitle] = useState(initialMessage ? "수락 마감" : "");
  const [pending, startTransition] = useTransition();

  return (
    <>
      {canAccept ? (
      <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-20 w-full max-w-md -translate-x-1/2 px-4">
        <PrimaryButton
          type="button"
          pending={pending}
          onClick={() => {
            startTransition(async () => {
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
          작업 수락하기
        </PrimaryButton>
      </div>
      ) : null}
      {message ? <Modal title={title || "안내"} body={message} onClose={() => setMessage(null)} /> : null}
    </>
  );
}
