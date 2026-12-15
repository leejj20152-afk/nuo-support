"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { resendJobPush, updateJobFee } from "@/app/actions/jobs";
import { ConfirmModal, Notice, inputClass } from "@/components/ui";
import { formatWon } from "@/lib/format";

type RecipientInfo =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; count: number; skipped: boolean };

export function FeeAdjustPanel({
  jobId,
  fee,
  sido,
  sigungu,
}: {
  jobId: string;
  fee: number;
  sido: string;
  sigungu: string;
}) {
  const router = useRouter();
  const [feeDigits, setFeeDigits] = useState(String(fee));
  const [recipients, setRecipients] = useState<RecipientInfo>({ status: "loading" });
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [savingFee, startFeeTransition] = useTransition();
  const [sending, startSendTransition] = useTransition();

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ jobId, sido, sigungu });
    fetch(`/api/jobs/recipients?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((data: { ok?: boolean; count?: number; skipped?: boolean }) => {
        if (!data.ok) {
          setRecipients({ status: "error" });
          return;
        }
        setRecipients({ status: "ready", count: data.count ?? 0, skipped: Boolean(data.skipped) });
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name !== "AbortError") setRecipients({ status: "error" });
      });
    return () => controller.abort();
  }, [jobId, sido, sigungu]);

  const parsedFee = Number(feeDigits || 0);
  const feeChanged = parsedFee > 0 && parsedFee !== fee;
  const ready = recipients.status === "ready" ? recipients : null;

  function handleSaveFee() {
    setFeedback(null);
    if (!feeChanged) {
      setFeedback({ tone: "danger", text: "현재 금액과 다른 금액을 입력해 주세요." });
      return;
    }
    startFeeTransition(async () => {
      const result = await updateJobFee(jobId, feeDigits);
      setFeedback({
        tone: result.ok ? "ok" : "danger",
        text: result.ok ? `${result.message} 아래에서 조정된 금액으로 푸시 알림을 다시 보낼 수 있습니다.` : result.message,
      });
      if (result.ok) router.refresh();
    });
  }

  function validateResend() {
    setFeedback(null);
    if (feeChanged) {
      setFeedback({ tone: "danger", text: "입력한 금액을 먼저 '금액 조정 저장'으로 반영한 뒤 다시 알려 주세요." });
      return false;
    }
    if (!ready) {
      setFeedback({ tone: "danger", text: "푸시 알림 대상 인원을 확인하는 중입니다. 잠시 후 다시 시도해 주세요." });
      return false;
    }
    if (ready.skipped || ready.count === 0) {
      setFeedback({ tone: "danger", text: "지금 이 지역·요청시간에 푸시 알림을 받을 담당자가 없습니다." });
      return false;
    }
    return true;
  }

  function handleResend() {
    startSendTransition(async () => {
      const result = await resendJobPush(jobId);
      setConfirmOpen(false);
      if (!result.ok) {
        setFeedback({ tone: "danger", text: result.message });
        return;
      }
      setFeedback({ tone: "ok", text: result.message });
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          의뢰 금액 조정 · 푸시 알림 다시 보내기
        </h3>
        <span className="rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-bold text-[#092044]">
          무료
        </span>
      </div>
      <p className="mt-1.5 pl-2.5 text-[11px] leading-4 text-[#5c6d7e]">
        조정한 금액은 의뢰 목록·상세에 바로 반영됩니다. 금액을 바꾼 뒤 해당 지역 담당자에게 앱 푸시 알림을 무료로 다시 보낼 수 있습니다.
      </p>

      <div className="mt-3.5 space-y-2">
        <label className="block text-sm font-bold text-[#092044]" htmlFor={`fee-${jobId}`}>
          외주용역비 <span className="text-xs font-semibold text-[#5c6d7e]">(현재 {formatWon(fee)}원)</span>
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              id={`fee-${jobId}`}
              inputMode="numeric"
              value={feeDigits ? formatWon(Number(feeDigits)) : ""}
              onChange={(event) => setFeeDigits(event.target.value.replace(/\D/g, "").slice(0, 9))}
              placeholder="150,000"
              className={`${inputClass} pr-10 font-bold`}
            />
            <span className="absolute top-1/2 right-3.5 -translate-y-1/2 text-sm font-bold text-[#092044]">원</span>
          </div>
          <button
            type="button"
            onClick={handleSaveFee}
            disabled={savingFee || sending || !feeChanged}
            className="h-12 shrink-0 rounded-xl bg-[#092044] px-4 text-sm font-extrabold text-white transition active:bg-[#123163] disabled:opacity-45"
          >
            {savingFee ? "저장 중" : "금액 조정 저장"}
          </button>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-[#092044]">푸시 알림 대상</span>
          <span className="text-[11px] font-semibold text-[#5c6d7e]">
            {recipients.status === "loading"
              ? "대상 확인 중"
              : recipients.status === "error"
                ? "대상 확인 실패"
                : `해당 지역 담당자 ${recipients.count}명`}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-4 text-[#5c6d7e]">
          인원 수 제한 없이 대상 전원에게 발송되며 이용료는 없습니다. 같은 금액으로 반복해서 눌러도 이미 받은 담당자에게는 다시 보내지 않습니다.
        </p>
        <button
          type="button"
          disabled={sending || savingFee || recipients.status !== "ready"}
          onClick={() => {
            if (validateResend()) setConfirmOpen(true);
          }}
          className="mt-3 flex h-11 w-full items-center justify-center rounded-xl border border-[#c89516]/55 bg-[#fdf8ed] text-sm font-extrabold text-[#092044] transition active:bg-[#f6ebd0] disabled:opacity-50"
        >
          {sending ? "발송 중..." : `${formatWon(fee)}원으로 푸시 알림 다시 보내기`}
        </button>
      </div>

      {feedback ? (
        <div className="mt-3">
          <Notice tone={feedback.tone}>{feedback.text}</Notice>
        </div>
      ) : null}

      {confirmOpen ? (
        <ConfirmModal
          title="푸시 알림 다시 보내기"
          body={`의뢰 금액 ${formatWon(fee)}원으로 해당 지역 담당자 ${ready?.count ?? 0}명에게 앱 푸시 알림을 다시 보냅니다. (무료)`}
          confirmLabel="다시 보내기"
          cancelLabel="취소"
          pending={sending}
          onConfirm={handleResend}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}
    </section>
  );
}
