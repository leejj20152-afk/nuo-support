"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelJob, completeJob } from "@/app/actions/jobs";
import { Notice, PrimaryButton } from "@/components/ui";

export function LifecyclePanel({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <section className="space-y-2.5">
      {done ? <Notice tone="ok">{done}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <PrimaryButton
        type="button"
        pending={pending}
        onClick={() => {
          setError("");
          startTransition(async () => {
            const result = await completeJob(jobId);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            setDone(result.message);
            router.refresh();
          });
        }}
      >
        작업 완료 보고
      </PrimaryButton>
      <button
        type="button"
        className="flex h-12 w-full items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#b42318] active:bg-[#fef5f4]"
        onClick={() => {
          setOpen((value) => !value);
          setError("");
        }}
      >
        수락 취소
      </button>
      {open ? (
        <form
          className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = reason.trim();
            if (!clean) {
              setError("취소 사유를 입력해 주세요.");
              return;
            }
            setError("");
            startTransition(async () => {
              const result = await cancelJob(jobId, clean);
              if (!result.ok) {
                setError(result.message);
                return;
              }
              setDone(result.message);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <label className="block text-sm font-bold text-[#092044]">
            취소 사유
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              rows={3}
              maxLength={500}
              placeholder="취소 사유를 입력해 주세요"
              className="mt-2 w-full rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base font-normal text-[#122033] outline-none focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-[#b42318] text-sm font-bold text-white disabled:opacity-50"
          >
            {pending ? "처리 중..." : "취소하고 다시 모집"}
          </button>
        </form>
      ) : null}
    </section>
  );
}
