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
    <section className="space-y-3">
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
        작업 완료
      </PrimaryButton>
      <button
        type="button"
        className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-white text-sm font-bold text-danger"
        onClick={() => {
          setOpen((value) => !value);
          setError("");
        }}
      >
        수락 취소
      </button>
      {open ? (
        <form
          className="space-y-3 rounded-3xl border border-line bg-white p-4"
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
          <label className="block text-sm font-semibold">
            취소 사유
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              rows={3}
              maxLength={500}
              placeholder="취소 사유를 입력해 주세요"
              className="mt-2 w-full rounded-xl border border-line px-3 py-3 text-base outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="flex h-12 w-full items-center justify-center rounded-2xl bg-danger text-sm font-bold text-white disabled:opacity-50"
          >
            {pending ? "처리 중..." : "취소하고 다시 모집"}
          </button>
        </form>
      ) : null}
    </section>
  );
}
