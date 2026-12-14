"use client";

import { useState, type ReactNode } from "react";
import { StatusPill } from "@/components/ui";
import { formatWon, shortSido } from "@/lib/format";
import { ALIMTALK_POINT_COST } from "@/lib/points-constants";
import { SIDO_ORDER } from "@/lib/regions";

/* ──────────────────────────────────────────────────────────────
 * '의뢰 발송 → 지역 담당 알림 → 의뢰자 선택·승인' 흐름 예시 화면입니다.
 * 모든 업체명·연락처·주소·금액은 가상 데이터이며 실제 의뢰·회원과 무관합니다.
 * ────────────────────────────────────────────────────────────── */

export type DemoConfirm = {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
};

function LockIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function ConfidentialNotice({ title = "가맹점 정보 보호", children }: { title?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#c89516]/50 bg-[#fdf8ed] px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-[#092044]">
        <LockIcon />
        {title}
      </p>
      <p className="mt-1 break-keep text-[11.5px] font-medium leading-[1.1rem] text-[#7a5608]">{children}</p>
    </div>
  );
}

function FlowHeader({ step, title, description }: { step: number; title: string; description: string }) {
  return (
    <header className="border-b border-[#e5ebf1] bg-white px-4 pb-3 pt-3">
      <p className="flex items-center gap-1.5 text-[10.5px] font-extrabold text-[#946c0a]">
        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#c89516] text-[10px] text-white">{step}</span>
        STEP {step} / 3
      </p>
      <h1 className="mt-1 text-lg font-extrabold tracking-tight text-[#092044]">{title}</h1>
      <p className="mt-1 break-keep text-[12px] leading-[1.15rem] text-[#5c6d7e]">{description}</p>
    </header>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`h-8 whitespace-nowrap rounded-lg border px-2.5 text-[11.5px] font-bold transition-colors ${
        active ? "border-[#092044] bg-[#092044] text-white" : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569]"
      }`}
    >
      {children}
    </button>
  );
}

function FieldBlock({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] font-bold text-[#092044]">{label}</p>
      {children}
      {hint ? <p className="mt-1.5 break-keep text-[11px] leading-4 text-[#5c6d7e]">{hint}</p> : null}
    </div>
  );
}

const demoInputClass =
  "h-10 w-full rounded-xl border border-[#dfe6ee] bg-white px-3 text-[13px] text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12";

const NextButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex h-11 w-full items-center justify-center rounded-xl border border-[#092044] bg-white text-[13px] font-extrabold text-[#092044] active:bg-[#f8fafc]"
  >
    {children}
  </button>
);

/* ───────────── 1단계: 의뢰 등록·발송 ───────────── */

const WORK_ITEMS = ["POS 점검", "키오스크 설치", "테이블오더 연동", "네트워크 작업"] as const;
const WORK_TYPES = ["A/S", "설치", "수거", "기타작업"] as const;
const VISIT_OPTIONS = ["당일 긴급", "내일 오전", "내일 오후", "일정 협의"] as const;
/** 예시 화면용 가상 알림톡 수신 대상 인원 */
const DEMO_RECIPIENT_TOTAL = 12;

export function DemoSend({ onNext }: { onNext: () => void }) {
  const [sido, setSido] = useState<string>("부산광역시");
  const [sigungu, setSigungu] = useState("금정구");
  const [workType, setWorkType] = useState<(typeof WORK_TYPES)[number]>("설치");
  const [item, setItem] = useState<(typeof WORK_ITEMS)[number]>("테이블오더 연동");
  const [visit, setVisit] = useState<(typeof VISIT_OPTIONS)[number]>("내일 오후");
  const [detail, setDetail] = useState("테이블오더 태블릿 6대 설치 및 POS 연동 테스트");
  const [fee, setFee] = useState("280,000");
  const [sent, setSent] = useState(false);
  const [sendAlimtalk, setSendAlimtalk] = useState(true);
  const [countDigits, setCountDigits] = useState("5");

  const sendCount = Number(countDigits || "0");
  const countValid = sendCount >= 1 && sendCount <= DEMO_RECIPIENT_TOTAL;
  const estimatedCost = sendAlimtalk ? sendCount * ALIMTALK_POINT_COST : 0;
  const canSend = !sendAlimtalk || countValid;

  return (
    <div className="min-h-full bg-[#f8fafc] pb-5">
      <FlowHeader
        step={1}
        title="의뢰 등록"
        description="현장 지역과 작업 내용을 입력하고 알림톡 발송 여부·인원 수를 정해 의뢰합니다. 알림톡 없이 단순 게재도 가능합니다."
      />
      <div className="space-y-3.5 px-3.5 pt-3.5">
        <FieldBlock label="현장 지역 (시/도 · 시/군/구)">
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="시·도(예시)"
              value={sido}
              onChange={(event) => setSido(event.target.value)}
              className={demoInputClass}
            >
              {SIDO_ORDER.map((name) => (
                <option key={name} value={name}>
                  {shortSido(name)}
                </option>
              ))}
            </select>
            <input
              aria-label="시·군·구(예시)"
              value={sigungu}
              onChange={(event) => setSigungu(event.target.value)}
              className={demoInputClass}
              placeholder="예: 금정구"
            />
          </div>
        </FieldBlock>

        <FieldBlock label="의뢰유형">
          <div className="flex flex-wrap gap-1.5">
            {WORK_TYPES.map((type) => (
              <Chip key={type} active={workType === type} onClick={() => setWorkType(type)}>
                {type}
              </Chip>
            ))}
          </div>
        </FieldBlock>

        <FieldBlock label="작업 항목 (예시)">
          <div className="flex flex-wrap gap-1.5">
            {WORK_ITEMS.map((name) => (
              <Chip key={name} active={item === name} onClick={() => setItem(name)}>
                {name}
              </Chip>
            ))}
          </div>
        </FieldBlock>

        <FieldBlock label="희망 방문 일시 · 조건" hint="한국 시간 기준입니다. 당일 긴급은 지금 활동 가능한 회원에게 우선 전달됩니다.">
          <div className="flex flex-wrap gap-1.5">
            {VISIT_OPTIONS.map((option) => (
              <Chip key={option} active={visit === option} onClick={() => setVisit(option)}>
                {option}
              </Chip>
            ))}
          </div>
        </FieldBlock>

        <FieldBlock label="상세 작업 내용">
          <textarea
            aria-label="상세 작업 내용(예시)"
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            rows={3}
            className="w-full resize-none rounded-xl border border-[#dfe6ee] bg-white px-3 py-2 text-[13px] leading-5 text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
          />
          <div className="mt-2">
            <ConfidentialNotice>
              매장명·상세 주소·연락처는 의뢰 내용에 적지 않아도 됩니다. 의뢰자가 최종 선택한 업체에게만 직접 안내합니다.
            </ConfidentialNotice>
          </div>
        </FieldBlock>

        <FieldBlock label="외주용역비">
          <div className="relative">
            <input
              aria-label="외주용역비(예시)"
              inputMode="numeric"
              value={fee}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 8);
                setFee(digits ? formatWon(Number(digits)) : "");
              }}
              className={`${demoInputClass} pr-8 text-right tabular-nums`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-bold text-[#5c6d7e]">원</span>
          </div>
        </FieldBlock>

        <div className="rounded-xl border border-[#c89516]/50 bg-[#fdf8ed] px-3 py-2.5">
          <p className="text-[11.5px] font-extrabold text-[#092044]">대리점 협업 목적 무료 운영 · 이용료 안내</p>
          <ul className="mt-1 space-y-1 text-[11.5px] font-medium leading-[1.1rem] text-[#7a5608]">
            <li className="break-keep">
              · 의뢰 <strong className="font-extrabold text-[#092044]">단순 게재는 이용료가 일체 없습니다.</strong>
            </li>
            <li className="break-keep">
              · <strong className="font-extrabold text-[#092044]">알림톡을 발송할 때에만</strong> 소정의 문자 이용료가 발생합니다.
            </li>
            <li className="break-keep">· 그 외 모든 서비스는 대리점 협업 목적으로 무료입니다.</li>
          </ul>
        </div>

        {/* 알림톡 발송 여부·인원 수 설정 (실제 의뢰 등록 폼의 설정 항목을 간략히 재현) */}
        <section className="space-y-2.5 rounded-xl border border-[#e3eaf0] bg-white p-3">
          <h2 className="border-l-2 border-[#c89516] pl-2 text-[12px] font-extrabold text-[#092044]">알림톡 발송 설정</h2>
          <p className="break-keep text-[11.5px] font-semibold leading-[1.1rem] text-[#946c0a]">
            알림톡 발송 여부와 발송 인원 수는 의뢰자가 직접 조정합니다. 알림톡 없이 앱 의뢰서만 등록하는 단순 게재로도 의뢰할 수 있습니다.
          </p>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
            {[
              { value: true, title: "알림톡 발송", sub: `건당 ${ALIMTALK_POINT_COST}P 차감` },
              { value: false, title: "알림톡 미발송", sub: "단순 게재 · 0P" },
            ].map((option) => {
              const active = sendAlimtalk === option.value;
              return (
                <button
                  key={option.title}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSendAlimtalk(option.value)}
                  className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-1.5 py-1 text-center transition-colors ${
                    active ? "bg-[#092044] text-white" : "text-[#5c6d7e]"
                  }`}
                >
                  <span className="text-[12px] font-extrabold">{option.title}</span>
                  <span className={`text-[10px] font-semibold ${active ? "text-white/80" : "text-[#64748b]"}`}>{option.sub}</span>
                </button>
              );
            })}
          </div>

          {sendAlimtalk ? (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-[#5c6d7e]">
                {shortSido(sido)} {sigungu || "해당 지역"} 알림톡 수신 대상 (예시){" "}
                <strong className="font-extrabold text-[#092044]">{DEMO_RECIPIENT_TOTAL}명</strong>
              </p>
              <div>
                <label htmlFor="demo-notify-count" className="mb-1 block text-[12px] font-bold text-[#092044]">
                  알림톡 발송 인원 수
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      id="demo-notify-count"
                      inputMode="numeric"
                      autoComplete="off"
                      value={countDigits}
                      onChange={(event) => setCountDigits(event.target.value.replace(/\D/g, "").slice(0, 3))}
                      placeholder={`1 ~ ${DEMO_RECIPIENT_TOTAL}`}
                      className={`${demoInputClass} pr-8 font-bold tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-bold text-[#092044]">명</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCountDigits(String(DEMO_RECIPIENT_TOTAL))}
                    className="h-10 shrink-0 whitespace-nowrap rounded-xl border border-[#c89516]/50 bg-[#fdf8ed] px-3 text-[12px] font-extrabold text-[#092044] active:bg-[#f8efe0]"
                  >
                    모두에게
                  </button>
                </div>
                {countValid ? (
                  <p className="mt-1 text-[11px] text-[#5c6d7e]">최소 1명 ~ 최대 {DEMO_RECIPIENT_TOTAL}명까지 조정할 수 있습니다.</p>
                ) : (
                  <p role="alert" className="mt-1 text-[11px] font-semibold text-[#b42318]">
                    1명 이상 {DEMO_RECIPIENT_TOTAL}명 이하로 입력해 주세요.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg border border-[#e5ebf1] bg-[#f8fafc] px-1.5 py-1.5">
                  <p className="text-[10px] font-medium text-[#5c6d7e]">발송 인원</p>
                  <p className="text-[12.5px] font-extrabold tabular-nums text-[#092044]">{countValid ? sendCount : 0}명</p>
                </div>
                <div className="rounded-lg border border-[#e5ebf1] bg-[#f8fafc] px-1.5 py-1.5">
                  <p className="text-[10px] font-medium text-[#5c6d7e]">건당</p>
                  <p className="text-[12.5px] font-extrabold tabular-nums text-[#092044]">{ALIMTALK_POINT_COST}P</p>
                </div>
                <div className="rounded-lg border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-1.5">
                  <p className="text-[10px] font-medium text-[#5c6d7e]">예상 차감</p>
                  <p className="text-[12.5px] font-extrabold tabular-nums text-[#092044]">{countValid ? estimatedCost : 0}P</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-[#e5ebf1] bg-[#f8fafc] px-3 py-2.5 text-[11.5px] leading-[1.1rem] text-[#5c6d7e]">
              <p className="font-bold text-[#092044]">앱 의뢰서만 등록 (알림톡 미발송)</p>
              <p className="mt-0.5 break-keep">
                포인트 차감 <strong className="font-bold text-[#092044]">0P</strong>, 이용료 없이 앱 의뢰 목록에 게재됩니다.
              </p>
            </div>
          )}
        </section>

        {sent ? (
          <div className="space-y-2.5">
            <div className="rounded-2xl border border-[#bfe3dc] bg-[#f2fbf9] px-3.5 py-3 text-[#0f6b63]">
              <p className="text-[13px] font-extrabold">
                {sendAlimtalk ? "의뢰가 등록되고 알림톡이 발송되었습니다 (예시)" : "의뢰가 게재되었습니다 (예시)"}
              </p>
              <p className="mt-1 break-keep text-[12px] font-medium leading-5">
                {sendAlimtalk
                  ? `${shortSido(sido)} ${sigungu || "해당 지역"} 활동 회원 ${sendCount}명에게 새 의뢰 알림톡이 전달됩니다. (예상 차감 ${estimatedCost}P) `
                  : "알림톡 없이 앱 의뢰 목록에만 게재되었고 이용료는 없습니다. "}
                지금은 {item} · {visit} · {fee || "0"}원 요약만 공개됩니다.
              </p>
            </div>
            <NextButton onClick={onNext}>다음 단계 · 지역 담당 알림 보기 →</NextButton>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canSend}
            onClick={() => setSent(true)}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white shadow-[0_4px_14px_rgba(9,32,68,0.14)] active:bg-[#123163] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sendAlimtalk ? `의뢰 발송 · 알림톡 ${countValid ? estimatedCost : 0}P` : "의뢰 게재 · 알림톡 미발송 0P"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ───────────── 2단계: 지역 담당 알림 도착·응답 ───────────── */

function MaskedRow({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <dt className="shrink-0 text-[11.5px] font-medium text-[#5c6d7e]">{label}</dt>
      <dd className="inline-flex items-center gap-1 rounded-md border border-dashed border-[#c89516]/60 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#946c0a]">
        <LockIcon className="h-3 w-3" />
        매칭 확정 후 공개
      </dd>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-[11.5px] font-medium text-[#5c6d7e]">{label}</dt>
      <dd className="min-w-0 break-keep text-right text-[12px] font-bold text-[#092044]">{value}</dd>
    </div>
  );
}

export function DemoAlert({ onNext }: { onNext: () => void }) {
  const [response, setResponse] = useState<null | "yes" | "no">(null);

  return (
    <div className="min-h-full bg-[#f8fafc] pb-5">
      <FlowHeader
        step={2}
        title="지역 담당 알림"
        description="활동 지역·작업 종목에 맞는 회원에게 새 의뢰 알림이 도착합니다. 알림 화면은 예시입니다."
      />
      <div className="space-y-3.5 px-3.5 pt-3.5">
        {/* 알림 도착 */}
        <div className="rounded-2xl bg-gradient-to-b from-[#092044] to-[#12376b] px-3 pb-3.5 pt-3">
          <p className="text-center text-[10.5px] font-semibold tracking-wide text-white/70">알림 도착 예시 · 오후 2:14</p>
          <div className="mt-2.5 rounded-2xl bg-white/95 px-3 py-2.5 shadow-[0_4px_14px_rgba(0,0,0,0.22)]">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#092044] text-[11px] font-extrabold text-[#e9c46a]">
                누
              </span>
              <p className="min-w-0 flex-1 truncate text-[10.5px] font-semibold text-[#5c6d7e]">누오서포트 · 방금</p>
            </div>
            <p className="mt-1.5 text-[13px] font-extrabold text-[#092044]">새 의뢰가 도착했습니다</p>
            <p className="mt-0.5 break-keep text-[11.5px] font-medium leading-[1.1rem] text-[#334155]">
              부산 금정구 · 설치 · 테이블오더 연동
              <br />
              희망 내일 오후 · 280,000원
            </p>
            <p className="mt-1 text-[10.5px] font-semibold text-[#946c0a]">매장명·상세 주소·연락처는 알림에 표시되지 않습니다.</p>
          </div>
        </div>

        {/* 의뢰 상세(매칭 전) */}
        <section className="rounded-2xl border border-[#e3eaf0] bg-white px-3.5 py-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="border-l-2 border-[#c89516] pl-2 text-[13px] font-extrabold text-[#092044]">알림을 누르면 보이는 의뢰</h2>
            <StatusPill status="open" compact />
          </div>
          <dl className="mt-2 divide-y divide-[#eef2f6]">
            <InfoRow label="의뢰 지역" value="부산 금정구" />
            <InfoRow label="작업 항목" value="테이블오더 연동 (설치)" />
            <InfoRow label="희망 일시" value="내일 오후" />
            <InfoRow label="외주용역비" value="280,000원" />
            <InfoRow label="요청 내용" value="태블릿 6대 설치 및 POS 연동 테스트" />
            <MaskedRow label="가맹점명" />
            <MaskedRow label="상세 주소" />
            <MaskedRow label="현장 담당 연락처" />
          </dl>
        </section>

        <ConfidentialNotice>
          매칭 전에는 지역·작업 요약만 보이며, 가맹점명·상세 주소·연락처 같은 민감한 가맹점 정보는 불특정 다수에게 공개하지 않습니다.
        </ConfidentialNotice>

        {/* 응답 선택 */}
        {response === null ? (
          <div className="space-y-2">
            <p className="text-center text-[12px] font-bold text-[#092044]">이 의뢰에 출동할 수 있나요?</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setResponse("yes")}
                className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-[13px] font-extrabold text-white shadow-[0_4px_14px_rgba(9,32,68,0.14)] active:bg-[#123163]"
              >
                출동 가능 · 작업희망
              </button>
              <button
                type="button"
                onClick={() => setResponse("no")}
                className="flex h-12 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-[13px] font-bold text-[#475569] active:bg-[#f8fafc]"
              >
                이번엔 어려워요
              </button>
            </div>
          </div>
        ) : response === "yes" ? (
          <div className="space-y-2.5">
            <div className="rounded-2xl border border-[#bfe3dc] bg-[#f2fbf9] px-3.5 py-3 text-[#0f6b63]">
              <p className="text-[13px] font-extrabold">작업희망이 접수되었습니다 (예시)</p>
              <p className="mt-1 break-keep text-[12px] font-medium leading-5">
                의뢰자가 접수된 후보를 비교해 1곳을 선택하면 알림이 옵니다. 선택되지 않으면 가맹점 정보는 공개되지 않습니다.
              </p>
            </div>
            <NextButton onClick={onNext}>다음 단계 · 의뢰자 선택·승인 보기 →</NextButton>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="rounded-2xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-[12px] font-medium leading-5 text-[#475569]">
              이번 의뢰는 넘겼습니다. 다른 지역 담당에게 계속 전달됩니다.
            </div>
            <button
              type="button"
              onClick={() => setResponse(null)}
              className="flex h-10 w-full items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-[12px] font-bold text-[#092044] active:bg-[#f8fafc]"
            >
              다시 선택하기
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────── 3단계: 의뢰자 선택 및 승인 ───────────── */

type Candidate = {
  id: string;
  name: string;
  kind: "업체" | "프리랜서";
  contact: string;
  rating: string;
  count: number;
  regions: string;
  note: string;
};

const CANDIDATES: Candidate[] = [
  {
    id: "c1",
    name: "예시 시스템",
    kind: "업체",
    contact: "담당 김예시",
    rating: "4.8",
    count: 23,
    regions: "부산 금정구·동래구·북구",
    note: "테이블오더·키오스크 설치 경험 다수",
  },
  {
    id: "c2",
    name: "예시 정보통신",
    kind: "업체",
    contact: "담당 이예시",
    rating: "4.6",
    count: 15,
    regions: "부산 금정구·해운대구",
    note: "네트워크·POS 장애 대응",
  },
  {
    id: "c3",
    name: "프리랜서 박예시",
    kind: "프리랜서",
    contact: "담당 박예시",
    rating: "4.9",
    count: 8,
    regions: "부산 금정구·연제구",
    note: "야간·주말 출동 가능",
  },
];

export function DemoSelect({
  openConfirm,
  onDone,
}: {
  openConfirm: (spec: DemoConfirm) => void;
  onDone: () => void;
}) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const picked = CANDIDATES.find((candidate) => candidate.id === pickedId) ?? null;

  return (
    <div className="min-h-full bg-[#f8fafc] pb-5">
      <FlowHeader
        step={3}
        title="후보 선택 · 승인"
        description="접수된 지역 담당 후보를 확인하고, 의뢰자가 최종 1곳을 선택해 승인하면 의뢰가 진행중으로 바뀝니다."
      />
      <div className="space-y-3 px-3.5 pt-3.5">
        {/* 내 의뢰 요약 */}
        <article className="overflow-hidden rounded-xl border border-[#e3eaf0] bg-white shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          <div className="flex items-start justify-between gap-2 px-3 py-2.5">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-[13px] font-bold text-[#092044]">
                내 의뢰 <span className="text-[#cbd5e1]">·</span>{" "}
                <span className="text-xs font-medium text-[#475569]">부산 금정구</span>
              </p>
              <p className="truncate text-[11px] text-[#5c6d7e]">테이블오더 태블릿 6대 설치 및 POS 연동 테스트</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="inline-flex shrink-0 items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
                  설치
                </span>
                <StatusPill status={picked ? "matched" : "open"} compact />
                {!picked ? (
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#c89516] bg-[#fdf8ed] px-2 py-0.5 text-[10.5px] font-extrabold leading-none text-[#092044]">
                    지원자 {CANDIDATES.length}명
                  </span>
                ) : null}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="whitespace-nowrap text-[13px] font-extrabold tabular-nums text-[#092044]">280,000원</p>
              {picked ? (
                <p className="mt-1 max-w-[6.5rem] truncate text-[10px] font-semibold text-[#946c0a]">작업업체:{picked.name}</p>
              ) : null}
            </div>
          </div>
        </article>

        {!picked ? (
          <>
            <ConfidentialNotice>
              후보 업체에게는 아직 가맹점 정보가 공개되지 않았습니다. 승인하면 선택한 1곳과만 단독으로 정보를 주고받습니다.
            </ConfidentialNotice>

            <h2 className="border-l-2 border-[#c89516] pl-2 text-[13px] font-extrabold text-[#092044]">접수된 후보 (예시)</h2>
            <div className="space-y-2.5">
              {CANDIDATES.map((candidate, index) => (
                <div key={candidate.id} className="rounded-xl border border-[#dfe6ee] bg-white p-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 rounded bg-[#092044] px-1.5 py-1 text-[10px] font-extrabold leading-none text-[#f5d47a]">
                      {index + 1}순위
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-extrabold text-[#092044]">{candidate.name}</span>
                        <span className="rounded border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#092044]">
                          {candidate.kind}
                        </span>
                      </div>
                      <p className="text-[11.5px] font-semibold text-[#946c0a]">
                        ★ {candidate.rating} <span className="font-medium text-[#64748b]">· 수행 {candidate.count}건</span>
                      </p>
                      <p className="text-[11.5px] font-medium text-[#334155]">{candidate.contact}</p>
                      <p className="text-[11px] leading-4 text-[#5c6d7e]">활동 지역: {candidate.regions}</p>
                      <p className="text-[11px] leading-4 text-[#5c6d7e]">{candidate.note}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex justify-end border-t border-[#e5ebf2] pt-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        openConfirm({
                          title: "업체 최종 매칭 확정",
                          body: `${candidate.name}와(과) 매칭을 확정하시겠습니까?\n\n확정 시 의뢰 상태가 '진행중'으로 바뀌고, 선택한 업체에게만 가맹점 정보와 현장 세부 내용이 안내됩니다. 선정되지 않은 후보에게는 공개되지 않습니다.`,
                          confirmLabel: "매칭 확정하기",
                          onConfirm: () => setPickedId(candidate.id),
                        })
                      }
                      className="inline-flex h-8 items-center justify-center rounded-lg bg-[#092044] px-3.5 text-xs font-extrabold text-white active:bg-[#123163]"
                    >
                      이 업체로 매칭 확정
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl border border-[#bfe3dc] bg-[#f2fbf9] px-3.5 py-3 text-[#0f6b63]">
              <p className="text-[13px] font-extrabold">매칭이 확정되었습니다 (예시)</p>
              <p className="mt-1 break-keep text-[12px] font-medium leading-5">
                의뢰 상태가 요청중에서 <strong className="font-extrabold">진행중</strong>으로 전환되었고, {picked.name}에게 매칭 완료 알림이
                전달됩니다.
              </p>
            </div>

            <section className="rounded-2xl border-2 border-[#092044] bg-white px-3.5 py-3 shadow-[0_4px_14px_rgba(9,32,68,0.08)]">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-[#092044] px-2.5 py-1 text-[10.5px] font-extrabold text-[#f5d47a]">
                <LockIcon className="h-3 w-3" />
                {picked.name}와(과) 단독 소통
              </p>
              <p className="mt-2 break-keep text-[12px] font-medium leading-5 text-[#334155]">
                이제부터 가맹점 정보와 현장 세부 내용은 <strong className="font-extrabold text-[#092044]">매칭된 업체와만</strong> 직접 주고받습니다.
              </p>
              <dl className="mt-1.5 divide-y divide-[#eef2f6]">
                <InfoRow label="가맹점명" value="예시 카페 금정점 (가상)" />
                <InfoRow label="상세 주소" value="부산 금정구 예시로 12 (가상 주소)" />
                <InfoRow label="현장 담당 연락처" value="010-0000-0000 (가상)" />
                <InfoRow label="현장 안내" value="설치 위치·배선 도면은 전화로 안내" />
              </dl>
            </section>

            <div className="rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-2.5">
              <p className="text-[11.5px] font-extrabold text-[#092044]">선정되지 않은 후보</p>
              <ul className="mt-1 space-y-0.5">
                {CANDIDATES.filter((candidate) => candidate.id !== picked.id).map((candidate) => (
                  <li key={candidate.id} className="flex items-center justify-between gap-2 text-[11.5px] text-[#5c6d7e]">
                    <span className="min-w-0 truncate">{candidate.name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#946c0a]">
                      <LockIcon className="h-3 w-3" />
                      가맹점 정보 비공개
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <NextButton onClick={onDone}>내 의뢰 목록 화면 보기 →</NextButton>
          </>
        )}
      </div>
    </div>
  );
}
