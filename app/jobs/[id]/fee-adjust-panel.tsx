"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { resendJobAlimtalk, updateJobFee } from "@/app/actions/jobs";
import { ConfirmModal, Modal, Notice, inputClass } from "@/components/ui";
import { formatWon } from "@/lib/format";
import { ALIMTALK_POINT_COST } from "@/lib/points-constants";

type RecipientInfo =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; count: number; skipped: boolean; myPoints: number };

export function FeeAdjustPanel({
  jobId,
  fee,
  sido,
  sigungu,
  previousSendCount,
}: {
  jobId: string;
  fee: number;
  sido: string;
  sigungu: string;
  previousSendCount: number;
}) {
  const router = useRouter();
  const [feeDigits, setFeeDigits] = useState(String(fee));
  const [countDigits, setCountDigits] = useState("");
  const [recipients, setRecipients] = useState<RecipientInfo>({ status: "loading" });
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [insufficientOpen, setInsufficientOpen] = useState(false);
  const [savingFee, startFeeTransition] = useTransition();
  const [sending, startSendTransition] = useTransition();

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ jobId, sido, sigungu });
    fetch(`/api/jobs/recipients?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((data: { ok?: boolean; count?: number; skipped?: boolean; myPoints?: number }) => {
        if (!data.ok) {
          setRecipients({ status: "error" });
          return;
        }
        const count = data.count ?? 0;
        setRecipients({ status: "ready", count, skipped: Boolean(data.skipped), myPoints: data.myPoints ?? 0 });
        const suggested = Math.min(count, previousSendCount > 0 ? previousSendCount : count);
        setCountDigits((current) => current || (suggested > 0 ? String(suggested) : ""));
      })
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name !== "AbortError") setRecipients({ status: "error" });
      });
    return () => controller.abort();
  }, [jobId, sido, sigungu, previousSendCount]);

  const parsedFee = Number(feeDigits || 0);
  const feeChanged = parsedFee > 0 && parsedFee !== fee;
  const sendCount = /^\d+$/.test(countDigits) ? Number(countDigits) : 0;
  const requiredPoints = sendCount * ALIMTALK_POINT_COST;
  const ready = recipients.status === "ready" ? recipients : null;
  const myPoints = ready?.myPoints ?? 0;
  const shortage = ready ? Math.max(0, requiredPoints - myPoints) : 0;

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
        text: result.ok ? `${result.message} 아래에서 조정된 금액으로 알림톡을 재발송할 수 있습니다.` : result.message,
      });
      if (result.ok) router.refresh();
    });
  }

  function validateResend() {
    setFeedback(null);
    if (feeChanged) {
      setFeedback({ tone: "danger", text: "입력한 금액을 먼저 '금액 조정 저장'으로 반영한 뒤 재발송해 주세요." });
      return false;
    }
    if (!ready) {
      setFeedback({ tone: "danger", text: "수신 대상 인원을 확인하는 중입니다. 잠시 후 다시 시도해 주세요." });
      return false;
    }
    if (ready.skipped || ready.count === 0) {
      setFeedback({ tone: "danger", text: "이 지역에 알림톡 수신 대상(수행·모두 목적 승인 회원)이 없습니다." });
      return false;
    }
    if (sendCount < 1) {
      setFeedback({ tone: "danger", text: "발송 인원 수를 1명 이상의 숫자로 입력해 주세요." });
      return false;
    }
    if (sendCount > ready.count) {
      setFeedback({ tone: "danger", text: `이 지역의 수신 대상 인원은 최대 ${ready.count}명입니다.` });
      return false;
    }
    if (requiredPoints > myPoints) {
      setInsufficientOpen(true);
      return false;
    }
    return true;
  }

  function handleResend() {
    startSendTransition(async () => {
      const result = await resendJobAlimtalk(jobId, countDigits);
      setConfirmOpen(false);
      if (!result.ok) {
        if (result.code === "insufficient_points") {
          if (typeof result.currentPoints === "number" && ready) {
            setRecipients({ ...ready, myPoints: result.currentPoints });
          }
          setInsufficientOpen(true);
          return;
        }
        if (result.code === "exceeds_recipients" && ready && typeof result.availableCount === "number") {
          setRecipients({ ...ready, count: result.availableCount });
        }
        setFeedback({ tone: "danger", text: result.message });
        return;
      }
      if (ready) setRecipients({ ...ready, myPoints: Math.max(0, ready.myPoints - result.chargedPoints) });
      setFeedback({ tone: "ok", text: result.message });
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          의뢰 금액 조정 · 알림톡 재발송
        </h3>
        <span className="rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#092044]">
          보유 {ready ? `${formatWon(myPoints)}P` : "확인 중"}
        </span>
      </div>
      <p className="mt-1.5 pl-2.5 text-[11px] leading-4 text-[#5c6d7e]">
        조정한 금액은 의뢰 목록·상세에 바로 반영됩니다. 재발송 시 최초 발송과 같이 1명당 {ALIMTALK_POINT_COST}P가 추가 차감됩니다.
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
          <label className="text-sm font-bold text-[#092044]" htmlFor={`resend-count-${jobId}`}>
            알림톡 재발송 인원
          </label>
          <span className="text-[11px] font-semibold text-[#5c6d7e]">
            {recipients.status === "loading"
              ? "수신 대상 확인 중"
              : recipients.status === "error"
                ? "수신 대상 확인 실패"
                : `수신 가능 최대 ${recipients.count}명`}
          </span>
        </div>
        <div className="relative mt-2">
          <input
            id={`resend-count-${jobId}`}
            inputMode="numeric"
            value={countDigits}
            onChange={(event) => setCountDigits(event.target.value.replace(/\D/g, "").slice(0, 5))}
            placeholder="발송 인원"
            className={`${inputClass} pr-10 font-bold`}
          />
          <span className="absolute top-1/2 right-3.5 -translate-y-1/2 text-sm font-bold text-[#092044]">명</span>
        </div>
        <p className="mt-2 text-xs font-semibold text-[#092044]">
          차감 예정 {sendCount}명 × {ALIMTALK_POINT_COST}P ={" "}
          <strong className="font-extrabold text-[#c89516]">{formatWon(requiredPoints)}P</strong>
        </p>
        {ready && shortage > 0 ? (
          <p className="mt-1.5 text-[11px] font-semibold leading-4 text-[#b42318]">
            보유 포인트가 {formatWon(shortage)}P 부족합니다. 발송 인원을 줄이거나 포인트를 충전 후 사용해 주세요.
          </p>
        ) : (
          <p className="mt-1.5 text-[11px] leading-4 text-[#5c6d7e]">
            실제 발송 실패 또는 미발송 건은 포인트가 차감되지 않습니다.
          </p>
        )}
        <button
          type="button"
          disabled={sending || savingFee || recipients.status !== "ready"}
          onClick={() => {
            if (validateResend()) setConfirmOpen(true);
          }}
          className="mt-3 flex h-11 w-full items-center justify-center rounded-xl border border-[#c89516]/55 bg-[#fdf8ed] text-sm font-extrabold text-[#092044] transition active:bg-[#f6ebd0] disabled:opacity-50"
        >
          {sending ? "발송 중..." : `${formatWon(fee)}원으로 알림톡 재발송`}
        </button>
      </div>

      {feedback ? (
        <div className="mt-3">
          <Notice tone={feedback.tone}>{feedback.text}</Notice>
        </div>
      ) : null}

      {confirmOpen ? (
        <ConfirmModal
          title="알림톡 재발송 확인"
          body={`의뢰 금액 ${formatWon(fee)}원으로 ${sendCount}명에게 알림톡을 다시 보냅니다.\n${formatWon(requiredPoints)}P가 추가 차감됩니다. (보유 ${formatWon(myPoints)}P)`}
          confirmLabel="재발송"
          cancelLabel="취소"
          pending={sending}
          onConfirm={handleResend}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}

      {insufficientOpen ? (
        <Modal
          title="포인트 부족"
          body={`포인트를 충전 후 사용해주세요. (필요 ${formatWon(requiredPoints)}P · 보유 ${formatWon(myPoints)}P)`}
          onClose={() => setInsufficientOpen(false)}
        />
      ) : null}
    </section>
  );
}
