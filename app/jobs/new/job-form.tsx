"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createJob } from "@/app/actions/jobs";
import { Field, Notice, PrimaryButton, inputClass } from "@/components/ui";
import { WORK_TYPES, formatWon } from "@/lib/format";
import { REGIONS, SIDO_ORDER, isSido } from "@/lib/regions";

function seoulInputValue(offsetMs = 0) {
  const shifted = new Date(Date.now() + 9 * 60 * 60 * 1000 + offsetMs);
  return shifted.toISOString().slice(0, 16);
}

export function JobForm() {
  const router = useRouter();
  const [sido, setSido] = useState("");
  const [workType, setWorkType] = useState<string>(WORK_TYPES[0]);
  const [feeDigits, setFeeDigits] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const minVisit = useMemo(() => seoulInputValue(), []);
  const sigunguList = isSido(sido) ? REGIONS[sido] : [];

  return (
    <form
      className="space-y-4 px-5 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setError("");
        startTransition(async () => {
          const result = await createJob({
            sido,
            sigungu: String(form.get("sigungu") ?? ""),
            addressDetail: String(form.get("addressDetail") ?? ""),
            workType,
            customWorkType: String(form.get("customWorkType") ?? ""),
            visitLocal: String(form.get("visitLocal") ?? ""),
            description: String(form.get("description") ?? ""),
            feeDigits,
          });
          if (!result.ok) {
            setError(result.message);
            return;
          }
          router.push(`/jobs/${result.id}?notice=${result.mode}&count=${result.notifiedCount}`);
          router.refresh();
        });
      }}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Field label="현장 지역">
        <div className="grid grid-cols-2 gap-2">
          <select
            value={sido}
            onChange={(event) => setSido(event.target.value)}
            required
            className={inputClass}
          >
            <option value="">시/도</option>
            {SIDO_ORDER.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select name="sigungu" required disabled={!sido} className={inputClass}>
            <option value="">시/군/구</option>
            {sigunguList.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </Field>
      <Field label="상세 주소">
        <input name="addressDetail" required placeholder="도로명, 상호, 층수" className={inputClass} />
      </Field>
      <Field label="작업 유형">
        <select value={workType} onChange={(event) => setWorkType(event.target.value)} className={inputClass}>
          {WORK_TYPES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </Field>
      {workType === "기타" ? (
        <Field label="기타 작업">
          <input name="customWorkType" placeholder="직접 입력" className={inputClass} />
        </Field>
      ) : null}
      <Field label="희망 방문 일시" hint="한국 시간 기준입니다.">
        <input name="visitLocal" type="datetime-local" required min={minVisit} defaultValue={seoulInputValue(2 * 60 * 60 * 1000)} className={inputClass} />
      </Field>
      <Field label="상세 작업 내용">
        <textarea
          name="description"
          required
          rows={5}
          placeholder="장비, 증상, 현장 출입 방법"
          className="w-full rounded-xl border border-line bg-white px-3 py-3 text-base outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
        />
      </Field>
      <Field label="외주용역비" hint="숫자만 입력하면 천 단위 콤마가 표시됩니다.">
        <div className="relative">
          <input
            inputMode="numeric"
            value={feeDigits ? formatWon(Number(feeDigits)) : ""}
            onChange={(event) => setFeeDigits(event.target.value.replace(/\D/g, "").slice(0, 9))}
            placeholder="150,000"
            className={`${inputClass} pr-10`}
          />
          <span className="absolute top-1/2 right-3 -translate-y-1/2 text-sm font-semibold text-mute">원</span>
        </div>
      </Field>
      <p className="text-xs leading-5 text-mute">
        등록이 끝나면 같은 활동 지역의 승인 회원에게 알림이 갑니다. 수락은 앱의 내 지역 의뢰에서 합니다.
      </p>
      <PrimaryButton type="submit" pending={pending}>
        의뢰 등록
      </PrimaryButton>
    </form>
  );
}
