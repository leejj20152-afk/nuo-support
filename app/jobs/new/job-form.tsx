"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createJob } from "@/app/actions/jobs";
import { Field, Modal, Notice, PrimaryButton, inputClass } from "@/components/ui";
import { WORK_TYPES, formatWon, shortSido } from "@/lib/format";
import { seoulLocalInputValue } from "@/lib/kst";
import { ALIMTALK_POINT_COST } from "@/lib/points-constants";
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

export function JobForm({
  initialPoints,
  onSubmitted,
}: {
  initialPoints: number;
  onSubmitted?: () => void;
}) {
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
  const [sendAlimtalk, setSendAlimtalk] = useState(true);
  const [notifyCountDigits, setNotifyCountDigits] = useState("");
  const [myPoints, setMyPoints] = useState(initialPoints);
  const [recipientState, setRecipientState] = useState<RecipientState>({ status: "idle" });
  const [insufficientModalOpen, setInsufficientModalOpen] = useState(false);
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

  // 지역·의뢰 요청시간 변경 시 알림톡 수신 대상(수행·모두 목적 + 활동 요일·시간대 일치 승인 회원) 인원 수 조회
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
          myPoints?: number;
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
        if (typeof body.myPoints === "number") {
          setMyPoints(body.myPoints);
        }
        setRecipientState({
          status: "ready",
          count: nextCount,
          regionCount: typeof body.regionCount === "number" ? body.regionCount : nextCount,
          skipped: Boolean(body.skipped),
        });
        setNotifyCountDigits((current) => {
          const currentCount = /^\d+$/.test(current) ? Number(current) : 0;
          if (currentCount >= 1 && currentCount <= nextCount) return current;
          return nextCount > 0 ? String(nextCount) : "";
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
  const scheduleExcludedCount =
    effectiveRecipientState.status === "ready"
      ? Math.max(0, effectiveRecipientState.regionCount - effectiveRecipientState.count)
      : 0;
  const availableCount = effectiveRecipientState.status === "ready" ? effectiveRecipientState.count : 0;
  const parsedSendCount = /^\d+$/.test(notifyCountDigits) ? Number(notifyCountDigits) : 0;
  const isCountInRange =
    effectiveRecipientState.status === "ready" &&
    availableCount > 0 &&
    parsedSendCount >= 1 &&
    parsedSendCount <= availableCount;

  const estimatedCost = sendAlimtalk ? parsedSendCount * ALIMTALK_POINT_COST : 0;
  const isPointsInsufficient = sendAlimtalk && parsedSendCount > 0 && estimatedCost > myPoints;

  function handleDigitsKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const allowedControlKeys = [
      "Backspace",
      "Delete",
      "Tab",
      "ArrowLeft",
      "ArrowRight",
      "Home",
      "End",
      "Enter",
    ];
    if (allowedControlKeys.includes(event.key)) return;
    if (!/^[0-9]$/.test(event.key)) {
      event.preventDefault();
    }
  }

  if (!noticeAcknowledged) {
    return (
      <Modal
        title="가맹점 세부정보 안내"
        body={MERCHANT_PRIVACY_NOTICE}
        actionLabel="확인"
        onClose={() => setNoticeAcknowledged(true)}
      />
    );
  }

  return (
    <>
      <form
        className="space-y-4 px-4 py-4"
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

          if (sendAlimtalk) {
            if (effectiveRecipientState.status === "error") {
              setError("선택한 지역의 알림톡 수신 대상 인원을 확인하지 못했습니다. '알림톡 미발송'으로 선택해 주세요.");
              return;
            }
            if (effectiveRecipientState.status === "loading") {
              setError("선택한 지역의 알림톡 수신 대상 인원을 확인 중입니다. 잠시 후 다시 시도해 주세요.");
              return;
            }
            if (effectiveRecipientState.status === "ready" && effectiveRecipientState.skipped) {
              setError("알림톡 대상 조회가 준비되지 않았습니다. '알림톡 미발송'으로 등록해 주세요.");
              return;
            }
            if (effectiveRecipientState.status === "ready" && availableCount === 0) {
              setError(
                "선택한 지역에 알림톡 수신 대상(수행·모두 목적 승인 회원)이 0명입니다. '알림톡 미발송(앱 의뢰서만 등록)'을 선택해 주세요.",
              );
              return;
            }
            if (!/^\d+$/.test(notifyCountDigits) || parsedSendCount < 1) {
              setError("발송 인원 수를 1명 이상의 숫자로 입력해 주세요.");
              return;
            }
            if (effectiveRecipientState.status === "ready" && parsedSendCount > availableCount) {
              setError(`선택한 지역의 수신 대상 인원은 최대 ${availableCount}명입니다.`);
              return;
            }
            if (parsedSendCount * ALIMTALK_POINT_COST > myPoints) {
              setInsufficientModalOpen(true);
              setError("포인트를 충전 후 사용해주세요.");
              return;
            }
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
                sendAlimtalk,
                notifyCountDigits: sendAlimtalk ? notifyCountDigits : "0",
              });

              if (!result.ok) {
                if (result.code === "insufficient_points") {
                  if ("currentPoints" in result && typeof result.currentPoints === "number") {
                    setMyPoints(result.currentPoints);
                  }
                  setInsufficientModalOpen(true);
                  setError("포인트를 충전 후 사용해주세요.");
                  return;
                }
                if (result.code === "exceeds_recipients" && "availableCount" in result && typeof result.availableCount === "number") {
                  setRecipientState({
                    status: "ready",
                    count: result.availableCount,
                    regionCount:
                      effectiveRecipientState.status === "ready"
                        ? Math.max(effectiveRecipientState.regionCount, result.availableCount)
                        : result.availableCount,
                    skipped: false,
                  });
                }
                setError(result.message);
                return;
              }

              // 정상 등록 완료: 모달 닫기 콜백을 먼저 호출하여 모달을 깔끔히 닫음
              onSubmitted?.();
              const query = new URLSearchParams({
                notice: result.mode,
                count: String(result.notifiedCount),
                charged: String(result.chargedPoints),
              });
              router.push(`/jobs/${result.id}?${query.toString()}`);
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
                  setNotifyCountDigits("");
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
                  setNotifyCountDigits("");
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
                  ? "당일긴급은 의뢰 등록 시각을 요청시간으로 보고, 지금이 활동 요일·시간대인 회원에게만 알림톡이 발송됩니다."
                  : "희망 방문 일시가 활동 요일·시간대에 포함되는 회원에게만 알림톡이 발송됩니다."}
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

        {/* 알림톡 발송 여부 및 포인트 계산 카드 */}
        <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              알림톡 발송 및 포인트 설정
            </h2>
            <span className="rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#092044]">
              보유 {formatWon(myPoints)}P
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
            <button
              type="button"
              onClick={() => setSendAlimtalk(true)}
              className={`flex min-h-12 flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-colors ${
                sendAlimtalk
                  ? "bg-[#092044] text-white shadow-xs"
                  : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              <span className="text-xs font-extrabold sm:text-sm">알림톡 발송</span>
              <span className={`text-[10px] font-semibold ${sendAlimtalk ? "text-white/80" : "text-[#64748b]"}`}>
                건당 {ALIMTALK_POINT_COST}P 차감
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSendAlimtalk(false)}
              className={`flex min-h-12 flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-colors ${
                !sendAlimtalk
                  ? "bg-[#092044] text-white shadow-xs"
                  : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              <span className="text-xs font-extrabold sm:text-sm">알림톡 미발송</span>
              <span className={`text-[10px] font-semibold ${!sendAlimtalk ? "text-white/80" : "text-[#64748b]"}`}>
                앱 의뢰서만 등록 · 0P
              </span>
            </button>
          </div>

          {!sendAlimtalk ? (
            <div className="space-y-2 rounded-xl border border-[#e5ebf1] bg-[#f8fafc] p-3.5 text-xs leading-5 text-[#122033]">
              <p className="font-bold text-[#092044]">앱 의뢰서만 등록 (알림톡 미발송)</p>
              <p className="text-[#5c6d7e]">
                포인트 차감(<strong className="font-bold text-[#092044]">0P</strong>) 및 카카오 알림톡 발송 없이 앱 의뢰 목록에만 정상 등록됩니다.
              </p>
              <div className="flex items-center justify-between border-t border-[#e2e8f0] pt-2">
                <span className="text-[#5c6d7e]">예상 차감 포인트</span>
                <span className="font-extrabold tabular-nums text-[#092044]">0P</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5c6d7e]">내 보유 포인트</span>
                <span className="font-extrabold tabular-nums text-[#092044]">{formatWon(myPoints)}P</span>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* 지역별 작업목적(수행·모두 목적) 대상 인원 표시 */}
              <div className="rounded-xl border border-[#e5ebf1] bg-[#f8fafc] px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#5c6d7e]">
                    {sido && sigungu
                      ? `${shortSido(sido)} ${sigungu} 알림톡 수신 대상`
                      : "지역별 알림톡 수신 대상"}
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
                  선택 지역에서 활동하며 가입 목적이 <strong className="text-[#092044]">수행 목적</strong> 또는{" "}
                  <strong className="text-[#092044]">모두 목적</strong>이고, 의뢰 요청시간이{" "}
                  <strong className="text-[#092044]">활동 요일·시간대</strong>에 포함되는 승인 회원 수입니다. (본인, 의뢰 목적 전용 및 활동 시간 미설정 회원 제외)
                </p>
                {scheduleExcludedCount > 0 ? (
                  <p className="mt-1 text-[11px] font-semibold leading-4 text-[#7a5608]">
                    지역 회원 중 {formatWon(scheduleExcludedCount)}명은 요청시간이 활동 요일·시간대가 아니거나 미설정이라 제외되었습니다.
                  </p>
                ) : null}
              </div>

              {effectiveRecipientState.status === "error" ? (
                <Notice tone="danger">{effectiveRecipientState.message}</Notice>
              ) : null}

              {effectiveRecipientState.status === "ready" && effectiveRecipientState.skipped ? (
                <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] p-3.5 text-xs leading-5 text-[#7a5608]">
                  알림톡 수신 대상 조회 설정이 준비되지 않았습니다. 아래 버튼으로 알림톡 미발송(앱 의뢰서만 등록)을 선택할 수 있습니다.
                  <button
                    type="button"
                    onClick={() => setSendAlimtalk(false)}
                    className="mt-2.5 block h-9 w-full rounded-lg bg-[#092044] text-xs font-bold text-white"
                  >
                    알림톡 미발송(앱 의뢰서만 등록)으로 전환
                  </button>
                </div>
              ) : null}

              {effectiveRecipientState.status === "ready" && !effectiveRecipientState.skipped && availableCount === 0 ? (
                <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] p-3.5 text-xs leading-5 text-[#7a5608]">
                  <p className="font-bold">
                    {scheduleExcludedCount > 0
                      ? "의뢰 요청시간에 활동하는 지역 회원이 0명입니다."
                      : "선택한 지역에 알림톡 수신 대상 회원이 0명입니다."}
                  </p>
                  <p className="mt-1">
                    알림톡 없이 앱 의뢰 목록에만 등록하려면 &lsquo;알림톡 미발송&rsquo;을 선택해 주세요.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSendAlimtalk(false)}
                    className="mt-2.5 block h-9 w-full rounded-lg bg-[#092044] text-xs font-bold text-white"
                  >
                    알림톡 미발송(앱 의뢰서만 등록 · 0P)으로 전환
                  </button>
                </div>
              ) : null}

              {/* 발송 인원 수 직접 입력(숫자만) + '모두에게' 버튼 */}
              {effectiveRecipientState.status === "ready" && !effectiveRecipientState.skipped && availableCount > 0 ? (
                <>
                  <div>
                    <label htmlFor="notify-count-input" className="mb-1.5 block text-sm font-bold text-[#092044]">
                      알림톡 발송 인원 수
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          id="notify-count-input"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          value={notifyCountDigits}
                          onKeyDown={handleDigitsKeyDown}
                          onPaste={(event) => {
                            event.preventDefault();
                            const pasted = event.clipboardData.getData("text").replace(/\D/g, "");
                            setNotifyCountDigits(pasted.slice(0, 6));
                          }}
                          onChange={(event) => {
                            const digitsOnly = event.target.value.replace(/\D/g, "").slice(0, 6);
                            setNotifyCountDigits(digitsOnly);
                          }}
                          placeholder={`1 ~ ${availableCount}`}
                          className={`${inputClass} pr-10 font-bold tabular-nums`}
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm font-bold text-[#092044]">
                          명
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNotifyCountDigits(String(availableCount))}
                        className="h-12 shrink-0 whitespace-nowrap rounded-xl border border-[#c89516]/50 bg-[#fdf8ed] px-4 text-sm font-extrabold text-[#092044] transition active:bg-[#f8efe0]"
                      >
                        모두에게
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-[#5c6d7e]">
                      숫자만 입력 가능 (최소 1명 ~ 최대 {formatWon(availableCount)}명)
                    </p>
                    {notifyCountDigits !== "" && !isCountInRange ? (
                      <p role="alert" className="mt-1 text-xs font-semibold text-[#b42318]">
                        {parsedSendCount < 1
                          ? "발송 인원 수는 1명 이상 입력해 주세요."
                          : `해당 지역 수신 대상 인원(${formatWon(availableCount)}명) 이하로 입력해 주세요.`}
                      </p>
                    ) : null}
                  </div>

                  {/* 발송 인원 · 건당 30P · 예상 차감 포인트 · 내 보유 포인트 한눈에 보기 */}
                  <div className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-3.5">
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-[#e5ebf1] bg-white px-3 py-2">
                        <p className="text-[11px] font-medium text-[#5c6d7e]">발송 인원</p>
                        <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#092044]">
                          {formatWon(parsedSendCount)}명
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#e5ebf1] bg-white px-3 py-2">
                        <p className="text-[11px] font-medium text-[#5c6d7e]">건당 포인트</p>
                        <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#092044]">
                          {ALIMTALK_POINT_COST}P
                        </p>
                      </div>
                      <div
                        className={`rounded-lg border px-3 py-2 ${
                          isPointsInsufficient
                            ? "border-[#f1c4c0] bg-[#fef5f4]"
                            : "border-[#c89516]/35 bg-[#fdf8ed]"
                        }`}
                      >
                        <p className="text-[11px] font-medium text-[#5c6d7e]">예상 차감 포인트</p>
                        <p
                          className={`mt-0.5 text-sm font-extrabold tabular-nums ${
                            isPointsInsufficient ? "text-[#b42318]" : "text-[#092044]"
                          }`}
                        >
                          {formatWon(estimatedCost)}P
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#e5ebf1] bg-white px-3 py-2">
                        <p className="text-[11px] font-medium text-[#5c6d7e]">내 보유 포인트</p>
                        <p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#092044]">
                          {formatWon(myPoints)}P
                        </p>
                      </div>
                    </div>

                    {isPointsInsufficient ? (
                      <p role="alert" className="mt-2.5 text-xs font-bold text-[#b42318]">
                        보유 포인트가 {formatWon(estimatedCost - myPoints)}P 부족합니다. 발송 인원을 줄이거나 포인트를 충전 후 사용해 주세요.
                      </p>
                    ) : (
                      <p className="mt-2.5 text-[11px] leading-4 text-[#5c6d7e]">
                        실제 발송 실패 또는 미발송 건에 대해서는 포인트가 차감되지 않습니다.
                      </p>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}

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
            {sendAlimtalk
              ? parsedSendCount > 0
                ? `의뢰 등록 및 알림톡 발송 (${formatWon(estimatedCost)}P)`
                : "의뢰 등록 및 알림톡 발송"
              : "의뢰 등록 (알림톡 미발송 · 0P)"}
          </PrimaryButton>
        </section>
      </form>

      {insufficientModalOpen ? (
        <Modal
          title="포인트 부족"
          body="포인트를 충전 후 사용해주세요."
          actionLabel="확인"
          onClose={() => setInsufficientModalOpen(false)}
        />
      ) : null}
    </>
  );
}
