"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setRequestSubmissionLocked } from "@/app/actions/service-settings";
import { Notice } from "@/components/ui";
import { REQUEST_SUBMISSION_LOCKED_MESSAGE } from "@/lib/request-lock";

export function RequestLockCard({ locked }: { locked: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  function toggle(next: boolean) {
    setFeedback(null);
    startTransition(async () => {
      const result = await setRequestSubmissionLocked(next);
      if (!result.ok) {
        setFeedback({ tone: "danger", text: result.message });
        return;
      }
      setFeedback({
        tone: "ok",
        text: next
          ? "의뢰 등록을 잠갔습니다. 일반 회원은 의뢰서를 제출할 수 없습니다."
          : "의뢰 등록 잠금을 해제했습니다. 승인 회원은 바로 의뢰서를 제출할 수 있습니다.",
      });
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">서비스 오픈</h2>
      <p className="mt-2 text-sm font-extrabold text-[#092044]">
        {locked ? "의뢰 등록 잠금 중" : "의뢰 등록 가능"}
      </p>
      <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
        잠금 중에는 회원가입과 승인은 그대로 되고, 일반 회원은 의뢰서를 제출할 수 없습니다. 해제하면 승인 회원이 바로 제출할 수 있습니다.
      </p>
      {locked ? <p className="mt-2 text-xs leading-5 text-[#7a5608]">{REQUEST_SUBMISSION_LOCKED_MESSAGE}</p> : null}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={pending || locked}
          onClick={() => toggle(true)}
          className={`h-11 rounded-xl text-xs font-extrabold ${
            locked ? "bg-[#092044] text-white" : "border border-[#dfe6ee] bg-[#f8fafc] text-[#475569]"
          } disabled:opacity-70`}
        >
          잠금
        </button>
        <button
          type="button"
          disabled={pending || !locked}
          onClick={() => toggle(false)}
          className={`h-11 rounded-xl text-xs font-extrabold ${
            locked ? "border border-[#dfe6ee] bg-[#f8fafc] text-[#475569]" : "bg-[#c89516] text-[#092044]"
          } disabled:opacity-70`}
        >
          {pending ? "저장 중..." : "해제"}
        </button>
      </div>
      {feedback ? (
        <div className="mt-3">
          <Notice tone={feedback.tone}>{feedback.text}</Notice>
        </div>
      ) : null}
    </section>
  );
}
