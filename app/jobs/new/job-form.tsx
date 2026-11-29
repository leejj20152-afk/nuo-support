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
      className="space-y-4 px-4 py-4"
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

      <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          현장 위치 및 작업 정보
        </h2>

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
          <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
            {WORK_TYPES.map((item) => {
              const selected = workType === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setWorkType(item)}
                  className={`h-10 rounded-lg text-xs font-bold transition-colors ${
                    selected
                      ? "bg-[#092044] text-white"
                      : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="희망 방문 일시" hint="한국 시간 기준입니다.">
          <input
            name="visitLocal"
            type="datetime-local"
            required
            min={minVisit}
            defaultValue={seoulInputValue(2 * 60 * 60 * 1000)}
            className={inputClass}
          />
        </Field>

        <Field label="상세 작업 내용">
          <textarea
            name="description"
            required
            rows={5}
            placeholder="장비, 증상, 현장 출입 방법"
            className="w-full rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base text-[#122033] outline-none placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
          />
        </Field>

        <Field label="외주용역비" hint="숫자만 입력하면 천 단위 콤마가 표시됩니다.">
          <div className="relative">
            <input
              inputMode="numeric"
              value={feeDigits ? formatWon(Number(feeDigits)) : ""}
              onChange={(event) => setFeeDigits(event.target.value.replace(/\D/g, "").slice(0, 9))}
              placeholder="150,000"
              className={`${inputClass} pr-10 font-bold`}
            />
            <span className="absolute top-1/2 right-3.5 -translate-y-1/2 text-sm font-bold text-[#092044]">
              원
            </span>
          </div>
        </Field>

        <div className="rounded-xl border border-[#e5ebf1] bg-[#f8fafc] px-3.5 py-3 text-xs leading-5 text-[#5c6d7e]">
          등록이 완료되면 같은 활동 지역의 승인 회원에게 알림이 발송됩니다. 수락은 <strong className="font-bold text-[#092044]">내 지역 의뢰</strong>에서 선착순으로 진행됩니다.
        </div>

        <PrimaryButton type="submit" pending={pending}>
          의뢰 등록
        </PrimaryButton>
      </section>
    </form>
  );
}
