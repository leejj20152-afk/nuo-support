"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createJob } from "@/app/actions/jobs";
import { Field, Modal, Notice, PrimaryButton, inputClass } from "@/components/ui";
import { WORK_TYPES, formatWon, shortSido } from "@/lib/format";
import { seoulLocalInputValue } from "@/lib/kst";
import { REGIONS, SIDO_ORDER, isSido } from "@/lib/regions";
import { JOB_REFERENCE_MAX_LENGTH } from "@/lib/validators";

function seoulInputValue(offsetMs = 0) {
  return seoulLocalInputValue(offsetMs);
}

type RecipientState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; count: number; regionCount: number; skipped: boolean }
  | { status: "error"; message: string };

const MERCHANT_PRIVACY_NOTICE =
  "영업기밀 유출 방지를 위해 가맹점의 세부정보는 앱 데이터에 남기지않습니다. 반드시 작업자와 개별 소통하세요";

export function JobForm({ onSubmitted }: { onSubmitted?: () => void }) {
  const router = useRouter();
  const [noticeAcknowledged, setNoticeAcknowledged] = useState(false);
  const [sido, setSido] = useState("");
  const [sigungu, setSigungu] = useState("");
  const [workType, setWorkType] = useState<string>(WORK_TYPES[0]);
  const [isUrgent, setIsUrgent] = useState(false);
  const [visitLocal, setVisitLocal] = useState(() => seoulInputValue(2 * 60 * 60 * 1000));
  const [vanCompany, setVanCompany] = useState("");
  const [posProgram, setPosProgram] = useState("");
  const [feeDigits, setFeeDigits] = useState("");
  const [recipientState, setRecipientState] = useState<RecipientState>({ status: "idle" });
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const bottomErrorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error && bottomErrorRef.current) {
      bottomErrorRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [error]);

  const minVisit = useMemo(() => seoulInputValue(), []);
  const sigunguList = isSido(sido) ? REGIONS[sido] : [];

  // 지역·의뢰 요청시간 변경 시 앱 푸시 수신 대상(수행·모두 목적 + 푸시 수신 요일·시간대 일치 승인 회원) 인원 수를 참고용으로 조회
  useEffect(() => {
    if (!sido || !sigungu || (!isUrgent && !visitLocal)) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({ sido, sigungu });
    if (isUrgent) params.set("urgent", "1");
    else params.set("visitLocal", visitLocal);

    fetch(`/api/jobs/recipients?${params.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          count?: number;
          regionCount?: number;
          skipped?: boolean;
          message?: string;
        } | null;

        if (!res.ok || !body?.ok) {
          setRecipientState({
            status: "error",
            message: body?.message ?? "지역 수신 대상 인원을 조회하지 못했습니다.",
          });
          return;
        }

        const nextCount = typeof body.count === "number" ? body.count : 0;
        setRecipientState({
          status: "ready",
          count: nextCount,
          regionCount: typeof body.regionCount === "number" ? body.regionCount : nextCount,
          skipped: Boolean(body.skipped),
        });
      })
      .catch((fetchErr: unknown) => {
        if (fetchErr instanceof DOMException && fetchErr.name === "AbortError") return;
        setRecipientState({
          status: "error",
          message: "지역 수신 대상 인원 조회 중 네트워크 오류가 발생했습니다.",
        });
      });

    return () => controller.abort();
  }, [sido, sigungu, isUrgent, visitLocal]);

  function markRecipientsStale() {
    if (sido && sigungu) setRecipientState({ status: "loading" });
  }

  const effectiveRecipientState: RecipientState =
    !sido || !sigungu || (!isUrgent && !visitLocal) ? { status: "idle" } : recipientState;
  const availableCount = effectiveRecipientState.status === "ready" ? effectiveRecipientState.count : 0;
  if (!noticeAcknowledged) {
    return (
      <>
        <div className="px-5 py-10 text-center text-xs font-semibold text-[#5c6d7e]">
          가맹점 세부정보 보호 안내를 확인한 뒤 의뢰서를 작성할 수 있습니다.
        </div>
        <Modal
          title="가맹점 세부정보 안내"
          body={MERCHANT_PRIVACY_NOTICE}
          actionLabel="확인"
          onClose={() => setNoticeAcknowledged(true)}
        />
      </>
    );
  }

  return (
    <>
      <form
        className="pointer-events-auto space-y-4 px-4 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-8"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");

          if (!sido || !sigungu) {
            setError("현장 지역(시/도, 시/군/구)을 먼저 선택해 주세요.");
            return;
          }
          if (!feeDigits || Number(feeDigits) <= 0) {
            setError("외주용역비를 입력해 주세요.");
            return;
          }

          const form = new FormData(event.currentTarget);
          startTransition(async () => {
            try {
              const result = await createJob({
                sido,
                sigungu,
                workType,
                visitLocal: isUrgent ? "" : visitLocal,
                isUrgent,
                description: String(form.get("description") ?? ""),
                feeDigits,
                vanCompany,
                posProgram,
              });

              if (!result.ok) {
                setError(result.message);
                return;
              }

              // 정상 등록 완료: 모달 닫기 콜백을 먼저 호출하여 모달을 깔끔히 닫음
              onSubmitted?.();
              const query = new URLSearchParams({
                notice: result.mode,
                count: String(result.targetCount),
              });              router.push(`/jobs/${result.id}?${query.toString()}`);
              router.refresh();
            } catch (err) {
              console.error("[JobForm:submit] Unexpected error:", err);
              setError(
                err instanceof Error
                  ? err.message
                  : "의뢰 등록 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
              );
            }
          });
        }}
      >
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            현장 위치 및 작업 정보
          </h2>

          <Field
            label="현장 지역 (시/도 · 시/군/구)"
            hint="고객 및 현장 위치 보안 유지를 위해 시/도 및 시/군/구까지만 입력합니다."
          >
            <div className="grid grid-cols-2 gap-2">
              <select
                value={sido}
                onChange={(event) => {
                  setSido(event.target.value);
                  setSigungu("");
                  setRecipientState({ status: "idle" });
                }}
                required
                className={inputClass}
              >
                <option value="">시/도</option>
                {SIDO_ORDER.map((item) => (
                  <option key={item} value={item}>
                    {shortSido(item)}
                  </option>
                ))}
              </select>
              <select
                name="sigungu"
                value={sigungu}
                onChange={(event) => {
                  const nextSigungu = event.target.value;
                  setSigungu(nextSigungu);
                  setRecipientState(nextSigungu ? { status: "loading" } : { status: "idle" });
                }}
                required
                disabled={!sido}
                className={inputClass}
              >
                <option value="">시/군/구</option>
                {sigunguList.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </Field>

          <div className="rounded-xl border border-[#c89516]/35 bg-[#fdf8ed] px-3.5 py-2.5 text-xs leading-5 text-[#7a5608]">
            <strong className="font-bold text-[#092044]">지역 보안 안내:</strong> 협력자이자 경쟁자인 회원 간 고객·현장 위치 노출을 방지하기 위해{" "}
            <strong className="font-bold text-[#092044]">상세주소·번지·매장명은 의뢰서에 기재하지 않습니다.</strong> 세부 주소와 현장 일정 조율은 매칭 성사 후 당사자 간 직접 소통으로 진행해 주세요.
          </div>

          <Field label="의뢰유형">
            <select
              name="workType"
              value={workType}
              onChange={(event) => setWorkType(event.target.value)}
              required
              className={inputClass}
            >
              {WORK_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>

          <Field label="희망 방문 일시" hint="한국 시간 기준입니다.">
            <div className="space-y-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isUrgent}
                  onChange={(e) => {
                    setIsUrgent(e.target.checked);
                    markRecipientsStale();
                  }}
                  className="h-4 w-4 rounded border-[#dfe6ee] text-[#092044] focus:ring-[#092044]"
                />
                <span className="text-sm font-bold text-[#092044]">당일긴급 (날짜·시간 지정 없이 즉시 요청)</span>
              </label>
              {!isUrgent ? (
                <input
                  name="visitLocal"
                  type="datetime-local"
                  required
                  min={minVisit}
                  value={visitLocal}
                  onChange={(event) => {
                    setVisitLocal(event.target.value);
                    markRecipientsStale();
                  }}
                  className={inputClass}
                />
              ) : null}
              <p className="text-xs leading-5 text-[#5c6d7e]">
                {isUrgent
                  ? "당일긴급은 의뢰 등록 시각을 요청시간으로 보고, 지금이 푸시 수신 요일·시간대인 회원(미설정 회원은 매일 24시간 수신)에게 앱 푸시 알림이 발송됩니다."
                  : "희망 방문 일시가 푸시 수신 요일·시간대에 포함되는 회원(미설정 회원은 매일 24시간 수신)에게 앱 푸시 알림이 발송됩니다."}
              </p>
            </div>
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="밴 사 (선택)">
              <input
                name="vanCompany"
                value={vanCompany}
                onChange={(event) => setVanCompany(event.target.value.slice(0, JOB_REFERENCE_MAX_LENGTH))}
                maxLength={JOB_REFERENCE_MAX_LENGTH}
                autoComplete="off"
                placeholder="예: KIS"
                className={inputClass}
              />
            </Field>
            <Field label="포스프로그램 (선택)">
              <input
                name="posProgram"
                value={posProgram}
                onChange={(event) => setPosProgram(event.target.value.slice(0, JOB_REFERENCE_MAX_LENGTH))}
                maxLength={JOB_REFERENCE_MAX_LENGTH}
                autoComplete="off"
                placeholder="예: OKPOS"
                className={inputClass}
              />
            </Field>
          </div>
          <p className="-mt-2 text-xs leading-5 text-[#5c6d7e]">
            작업자 참고용 선택 항목이며 목록 카드에는 표시되지 않고 의뢰 상세에서만 확인할 수 있습니다.
          </p>

          <Field
            label="상세 작업 내용"
            hint="매장명·상세주소는 비공개로 두고, 장비·증상·필요 공구 등 작업 내용만 작성해 주세요."
          >
            <textarea
              name="description"
              required
              rows={5}
              placeholder="예: POS 본체 전원 불량 점검 및 메인보드 교체 예정 (세부 주소·매장명은 매칭 후 직접 안내)"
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
        </section>

        {/* 앱 푸시 알림 안내 카드 (무료 · 인원 제한 없음) */}
        <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              앱 푸시 알림 발송
            </h2>
            <span className="rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-bold text-[#092044]">
              무료
            </span>
          </div>

          <div className="rounded-xl border border-[#e5ebf1] bg-[#f8fafc] px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#5c6d7e]">
                {sido && sigungu ? `${shortSido(sido)} ${sigungu} 푸시 알림 대상` : "지역별 푸시 알림 대상"}
              </span>
              {effectiveRecipientState.status === "loading" ? (
                <span className="text-xs font-bold text-[#5c6d7e]">조회 중...</span>
              ) : effectiveRecipientState.status === "ready" ? (
                <span className="text-sm font-extrabold tabular-nums text-[#092044]">
                  총 {formatWon(availableCount)}명
                </span>
              ) : (
                <span className="text-xs font-semibold text-[#94a3b8]">지역 선택 필요</span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-4 text-[#5c6d7e]">
              의뢰를 등록하면 선택 지역에서 활동하는 <strong className="text-[#092044]">수행·모두 목적 승인 회원</strong> 전원에게
              앱 푸시 알림이 자동으로 발송됩니다. 의뢰 요청시간이 <strong className="text-[#092044]">푸시 수신 요일·시간대</strong>에
              포함되는 회원이 대상이며, 본인은 제외됩니다. 인원 수 제한과 이용료는 없습니다.
            </p>
            <p className="mt-1 text-[11px] leading-4 text-[#5c6d7e]">
              기기에서 푸시 알림 허용을 켜 둔 회원에게만 실제로 도착합니다. 내 정보에서 &lsquo;이 기기에서 알림 받기&rsquo;를 켜 두세요.
            </p>
          </div>

          {effectiveRecipientState.status === "error" ? (
            <Notice tone="danger">{effectiveRecipientState.message}</Notice>
          ) : null}

          {effectiveRecipientState.status === "ready" && !effectiveRecipientState.skipped && availableCount === 0 ? (
            <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] p-3.5 text-xs leading-5 text-[#7a5608]">
              <p className="font-bold">지금 조건에 맞는 푸시 알림 대상 회원이 0명입니다.</p>
              <p className="mt-1">
                의뢰는 그대로 등록되며 앱의 지역 의뢰 목록에 공개됩니다. 이후 해당 지역 회원이 접속하면 확인할 수 있습니다.
              </p>
            </div>
          ) : null}
          {error ? (
            <div
              ref={bottomErrorRef}
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-[#f1c4c0] bg-[#fef5f4] p-3.5 text-xs font-bold leading-5 text-[#b42318] shadow-xs"
            >
              <p className="flex items-center gap-1.5 text-sm font-extrabold text-[#912018]">
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z"
                    clipRule="evenodd"
                  />
                </svg>
                등록 진행 안내
              </p>
              <p className="mt-1">{error}</p>
            </div>
          ) : null}

          <PrimaryButton type="submit" pending={pending}>
            의뢰 등록 (해당 지역 전체 푸시 알림 · 무료)
          </PrimaryButton>
        </section>
      </form>
    </>
  );
}