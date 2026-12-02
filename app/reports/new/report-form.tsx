"use client";

import { useState, useTransition } from "react";
import { submitMemberReport } from "@/app/actions/reports";
import { Field, Notice, inputClass } from "@/components/ui";
import { formatBusinessNumber } from "@/lib/format";

export function MemberReportForm() {
  const [businessNumber, setBusinessNumber] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
      onSubmit={(event) => {
        event.preventDefault();
        setFeedback(null);
        startTransition(async () => {
          const result = await submitMemberReport({ businessNumber, companyName, reason });
          if (!result.ok) {
            setFeedback({ tone: "danger", text: result.message });
            return;
          }
          setBusinessNumber("");
          setCompanyName("");
          setReason("");
          setFeedback({
            tone: "ok",
            text: `${result.businessNumber} 신고가 접수되었습니다. 관리자가 확인합니다.`,
          });
        });
      }}
    >
      <Field label="사업자번호" hint="숫자 10자리. 하이픈은 있어도 없어도 됩니다.">
        <input
          value={businessNumber}
          onChange={(event) => setBusinessNumber(formatBusinessNumber(event.target.value))}
          inputMode="numeric"
          autoComplete="off"
          required
          placeholder="123-45-67890"
          className={inputClass}
        />
      </Field>
      <Field label="업체명">
        <input
          value={companyName}
          onChange={(event) => setCompanyName(event.target.value)}
          required
          maxLength={80}
          placeholder="신고 대상 업체명"
          className={inputClass}
        />
      </Field>
      <Field label="신고 사유" hint="언제, 어떤 일이 있었는지 10자 이상 구체적으로 적어 주세요.">
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          required
          minLength={10}
          maxLength={2000}
          rows={6}
          className={`${inputClass} h-auto py-3`}
        />
      </Field>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}
      <button
        type="submit"
        disabled={pending}
        className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#092044] text-sm font-extrabold text-white disabled:opacity-50"
      >
        {pending ? "접수 중..." : "신고 접수"}
      </button>
    </form>
  );
}
