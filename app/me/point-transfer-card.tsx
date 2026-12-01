"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { lookupPointRecipient, transferPoints } from "@/app/actions/points";
import { Field, Notice, inputClass } from "@/components/ui";
import type { PointTransferRow } from "@/lib/data";
import { formatDateDot, formatWon } from "@/lib/format";

type Recipient = { email: string; label: string; contact: string };

export function PointTransferCard({
  currentPoints,
  canTransfer,
  transfers,
  schemaMissing,
}: {
  currentPoints: number;
  canTransfer: boolean;
  transfers: PointTransferRow[];
  schemaMissing: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [amountText, setAmountText] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [lookupPending, startLookup] = useTransition();
  const [transferPending, startTransfer] = useTransition();

  const amount = /^\d+$/.test(amountText) ? Number(amountText) : NaN;
  const amountValid = Number.isInteger(amount) && amount >= 1 && amount <= currentPoints;

  function reset() {
    setEmail("");
    setRecipient(null);
    setAmountText("");
    setMemo("");
    setError("");
    setConfirmKey(null);
  }

  function handleLookup() {
    setError("");
    setRecipient(null);
    startLookup(async () => {
      const result = await lookupPointRecipient(email);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setRecipient({ email: result.email, label: result.label, contact: result.contact });
    });
  }

  function openConfirm() {
    setError("");
    if (!recipient) {
      setError("받는 회원을 먼저 확인해 주세요.");
      return;
    }
    if (!Number.isInteger(amount) || amount < 1) {
      setError("이관 포인트는 1P 이상의 정수로 입력해 주세요.");
      return;
    }
    if (amount > currentPoints) {
      setError("보유 포인트보다 많은 포인트는 이관할 수 없습니다.");
      return;
    }
    setConfirmKey(crypto.randomUUID());
  }

  function handleTransfer() {
    if (!recipient || !confirmKey || transferPending) return;
    const requestKey = confirmKey;
    startTransfer(async () => {
      const result = await transferPoints({ recipientEmail: recipient.email, amount, requestKey, memo });
      setConfirmKey(null);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      reset();
      setOpen(false);
      setSuccess(result.message);
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">포인트 이관</h3>
        {!open && canTransfer && !schemaMissing ? (
          <button
            type="button"
            onClick={() => {
              reset();
              setSuccess("");
              setOpen(true);
            }}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-[#092044] px-3.5 text-xs font-bold text-white active:bg-[#123163]"
          >
            포인트 보내기
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
        받는 회원의 <strong className="font-bold text-[#092044]">가입 이메일</strong>로 보유 포인트를 다른 승인 회원에게 이관합니다. 이관 완료 후에는 취소할 수 없습니다.
      </p>
      {!canTransfer ? (
        <div className="mt-3">
          <Notice tone="warn">가입 승인 완료 후 포인트를 이관할 수 있습니다.</Notice>
        </div>
      ) : null}
      {schemaMissing ? (
        <div className="mt-3">
          <Notice tone="warn">포인트 이관 DB가 준비되지 않았습니다. 관리자에게 문의해 주세요.</Notice>
        </div>
      ) : null}
      {success ? (
        <div className="mt-3">
          <Notice tone="ok">{success}</Notice>
        </div>
      ) : null}

      {open ? (
        <div className="mt-4 space-y-4">
          <Field label="받는 회원 가입 이메일">
            <div className="flex min-w-0 gap-2">
              <input
                type="email"
                inputMode="email"
                autoComplete="off"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setRecipient(null);
                }}
                placeholder="example@company.com"
                maxLength={254}
                className={`${inputClass} min-w-0 flex-1`}
              />
              <button
                type="button"
                disabled={lookupPending || email.trim().length === 0}
                onClick={handleLookup}
                className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[#092044] bg-white px-3.5 text-xs font-extrabold text-[#092044] active:bg-[#f8fafc] disabled:opacity-40 sm:text-sm"
              >
                {lookupPending ? "확인 중" : "회원 확인"}
              </button>
            </div>
          </Field>
          {recipient ? (
            <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-2.5 text-sm">
              <span className="font-bold text-[#092044]">{recipient.label}</span>
              {recipient.contact ? <span className="ml-1.5 text-xs text-[#5c6d7e]">(담당자 {recipient.contact})</span> : null}
            </div>
          ) : null}

          <Field label="이관 포인트" hint={`보유 ${formatWon(currentPoints)}P 이내의 정수로 입력해 주세요.`}>
            <input
              inputMode="numeric"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value.replace(/\D/g, "").slice(0, 7))}
              placeholder="예: 300"
              className={`${inputClass} tabular-nums`}
            />
          </Field>

          <Field label="메모 (선택)">
            <input
              value={memo}
              onChange={(event) => setMemo(event.target.value.slice(0, 100))}
              placeholder="예: 협력 업체 지원"
              className={inputClass}
            />
          </Field>

          {error ? (
            <p role="alert" className="rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2 text-xs font-semibold text-[#b42318]">
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={transferPending}
              onClick={() => {
                reset();
                setOpen(false);
              }}
              className="flex h-12 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#122033] active:bg-[#f8fafc] disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={!recipient || !amountValid || transferPending}
              onClick={openConfirm}
              className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163] disabled:opacity-40"
            >
              이관하기
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-4 border-t border-[#e8eef3] pt-3">
        <p className="text-xs font-extrabold text-[#092044]">이관 내역 (최근 {transfers.length}건)</p>
        {transfers.length === 0 ? (
          <p className="mt-2 text-xs text-[#5c6d7e]">포인트 이관 내역이 없습니다.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[#eef2f6]">
            {transfers.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-bold text-[#122033]">
                    {item.direction === "out" ? "보냄" : "받음"} · {item.counterpartLabel}
                  </p>
                  <p className="truncate text-[11px] text-[#5c6d7e]">
                    {formatDateDot(item.createdAt)}
                    {item.memo ? ` · ${item.memo}` : ""}
                  </p>
                </div>
                <span
                  className={`shrink-0 text-sm font-extrabold tabular-nums ${
                    item.direction === "out" ? "text-[#b42318]" : "text-[#0f6b63]"
                  }`}
                >
                  {item.direction === "out" ? "-" : "+"}
                  {formatWon(item.amount)}P
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {confirmKey && recipient ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#092044]/45 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] backdrop-blur-[1px] sm:items-center sm:pb-0">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="point-transfer-confirm-title"
            className="w-full max-w-md rounded-2xl border border-[#e3eaf0] bg-white p-6 shadow-xl"
          >
            <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">최종 확인</p>
            <h2 id="point-transfer-confirm-title" className="mt-1.5 text-lg font-extrabold text-[#092044]">
              포인트를 이관하시겠습니까?
            </h2>
            <dl className="mt-3 space-y-2 rounded-xl border border-[#e3eaf0] bg-[#f8fafc] p-3.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[#5c6d7e]">받는 회원</dt>
                <dd className="text-right font-bold text-[#122033]">{recipient.label}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#5c6d7e]">가입 이메일</dt>
                <dd className="min-w-0 break-all text-right font-semibold text-[#122033]">{recipient.email}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#5c6d7e]">이관 포인트</dt>
                <dd className="font-extrabold tabular-nums text-[#b42318]">{formatWon(amount)}P</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#5c6d7e]">이관 후 내 포인트</dt>
                <dd className="font-bold tabular-nums text-[#092044]">{formatWon(currentPoints - amount)}P</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-5 text-[#b42318]">이관 완료 후에는 취소·회수할 수 없습니다.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={transferPending}
                onClick={() => setConfirmKey(null)}
                className="flex h-12 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#122033] active:bg-[#f8fafc] disabled:opacity-50"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={transferPending}
                onClick={handleTransfer}
                className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163] disabled:opacity-50"
              >
                {transferPending ? "이관 중..." : "이관 확정"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
