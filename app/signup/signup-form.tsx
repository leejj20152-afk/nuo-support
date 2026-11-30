"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signUp } from "@/app/actions/auth";
import { RegionPicker } from "@/components/region-picker";
import { Field, Notice, PrimaryButton, inputClass } from "@/components/ui";
import { ACTIVITY_PURPOSE_OPTIONS, INITIAL_SIGNUP_POINTS } from "@/lib/points-constants";
import { formatWon } from "@/lib/format";
import type { Region } from "@/lib/regions";
import type { ActivityPurpose, MemberType } from "@/lib/types";

const SIGNUP_REQUIRED_NOTICES = [
  "누오서포트는 기업명이 아닌 POS 대표님들의 운영 보조를 위한 단순 현장출동 의뢰 커뮤니티 입니다.",
  "대표님의 사업자정보와 활동 지역을 등록 후 가입확인서를 제출하면 관리자가 검토 후 승인을 합니다.",
  "작업 의뢰를 등록하면 앱 목록에 등록되고 활동 지역의 회원들에게 알림이 전송됩니다. (특정 업체 직접 선정도 가능합니다.)",
  "의뢰자가 작업희망자를 선택하면 최종 매칭이 됩니다.",
  "비용 지불은 상호간에 협의 결정 후 직접 거래하시면 되며, 금전, 작업완성도에 따른 분쟁은 앱 관리자가 책임지지 않습니다.",
  "차후 대표님들의 요구에 따라 앱이 업데이트 될 예정이며, 그 과정에서 일부 기능은 소정의 유료로 전환 될 수 있습니다.",
  "업체간 금융거래사고 방지를 위해 사업자정보 및 개인정보 수집에 동의합니다.",
] as const;

export function SignupForm({ initialAgreed = false }: { initialAgreed?: boolean }) {
  const router = useRouter();
  const consentBoxRef = useRef<HTMLLabelElement>(null);
  const checkboxRef = useRef<HTMLInputElement>(null);

  const [agreed, setAgreed] = useState(initialAgreed);
  const [noticesExpanded, setNoticesExpanded] = useState(!initialAgreed);
  const [showConsentWarning, setShowConsentWarning] = useState(false);
  const [memberType, setMemberType] = useState<MemberType>("company");
  const [activityPurpose, setActivityPurpose] = useState<ActivityPurpose>("both");
  const [regions, setRegions] = useState<Region[]>([]);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  function focusConsentCheckbox() {
    setNoticesExpanded(true);
    setShowConsentWarning(true);
    consentBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    checkboxRef.current?.focus({ preventScroll: true });
  }

  if (confirming) {
    return (
      <div className="px-4 py-4">
        <Notice tone="ok">가입 메일을 보냈습니다. 메일의 인증 링크를 누른 뒤 로그인해 주세요.</Notice>
      </div>
    );
  }

  return (
    <form
      className="space-y-4 px-4 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!agreed) {
          focusConsentCheckbox();
          return;
        }
        const form = new FormData(event.currentTarget);
        setError("");
        startTransition(async () => {
          const result = await signUp({
            memberType,
            activityPurpose,
            companyName: String(form.get("companyName") ?? ""),
            contactName: String(form.get("contactName") ?? ""),
            phone: String(form.get("phone") ?? ""),
            baseLocation: String(form.get("baseLocation") ?? ""),
            email: String(form.get("email") ?? ""),
            password: String(form.get("password") ?? ""),
            regions,
            agreedToTerms: agreed,
          });
          if (!result.ok) {
            setError(result.message);
            return;
          }
          if (result.needsEmailConfirm) {
            setConfirming(true);
            return;
          }
          router.push("/me");
          router.refresh();
        });
      }}
    >
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {/* 0. 가입 전 필독 사항 안내 (첫 화면에서 동의 후 진입 시 접힘 상태 + 언제든 펼쳐 확인 가능) */}
      <section
        aria-labelledby="signup-required-notices-heading"
        className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="signup-required-notices-heading"
            className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]"
          >
            가입 전 필독 사항 안내 (1~7항)
          </h2>
          <button
            type="button"
            onClick={() => setNoticesExpanded((prev) => !prev)}
            className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2 hover:text-[#092044]"
          >
            {noticesExpanded ? "접기" : "전문 보기"}
          </button>
        </div>

        {noticesExpanded ? (
          <ol className="mt-3.5 space-y-2.5 border-t border-[#e8eef3] pt-3.5 text-[13.5px] leading-6 text-[#122033] sm:text-sm">
            {SIGNUP_REQUIRED_NOTICES.map((notice, index) => (
              <li key={notice} className="flex gap-1.5 break-keep">
                <span className="shrink-0 font-extrabold text-[#092044]">{index + 1}.</span>
                <span className="min-w-0">{notice}</span>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="mt-3.5">
          <label
            ref={consentBoxRef}
            className={`flex min-h-11 cursor-pointer select-none items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors ${
              agreed
                ? "border-[#092044]/35 bg-[#f8fafc]"
                : showConsentWarning
                  ? "border-[#b42318]/60 bg-[#fef5f4]"
                  : "border-[#dfe6ee] bg-[#f8fafc] hover:border-[#cbd5e1]"
            }`}
          >
            <span className="flex items-center gap-2.5">
              <input
                ref={checkboxRef}
                type="checkbox"
                checked={agreed}
                onChange={(event) => {
                  const next = event.target.checked;
                  setAgreed(next);
                  if (next) setShowConsentWarning(false);
                }}
                className="h-5 w-5 shrink-0 cursor-pointer rounded accent-[#092044]"
              />
              <span className="break-keep text-sm font-extrabold leading-5 text-[#092044]">
                위 모든 사항에 동의합니다.
              </span>
            </span>
            <span className="shrink-0 rounded-md border border-[#c89516]/40 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#092044]">
              {agreed ? "동의 완료" : "필수"}
            </span>
          </label>

          {showConsentWarning && !agreed ? (
            <p
              role="alert"
              className="mt-2 break-keep px-1 text-xs font-semibold leading-5 text-[#b42318]"
            >
              필독 사항 확인 후 &lsquo;위 모든 사항에 동의합니다.&rsquo;에 체크해 주세요.
            </p>
          ) : !agreed ? (
            <p className="mt-2 break-keep px-1 text-xs leading-5 text-[#5c6d7e]">
              필독 사항 동의에 체크하면 아래 가입 정보 입력 및 신청이 활성화됩니다.
            </p>
          ) : null}
        </div>
      </section>

      <div
        onClickCapture={(event) => {
          if (!agreed) {
            event.preventDefault();
            event.stopPropagation();
            focusConsentCheckbox();
          }
        }}
        className="space-y-4"
      >
        <fieldset
          disabled={!agreed}
          className={`min-w-0 space-y-4 border-0 p-0 transition-opacity ${
            agreed ? "opacity-100" : "pointer-events-none select-none opacity-55"
          }`}
        >
          {/* 1. 회원 구분 및 기본 사업장 정보 카드 */}
          <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                회원 구분 및 기본 정보
              </h2>
              <span className="text-[11px] font-semibold text-[#5c6d7e]">필수 입력</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
              {(
                [
                  ["company", "업체 관계자"],
                  ["freelancer", "개인 프리랜서"],
                ] as const
              ).map(([value, label]) => {
                const selected = memberType === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMemberType(value)}
                    className={`h-11 rounded-lg text-sm font-bold transition-colors ${
                      selected
                        ? "bg-[#092044] text-white shadow-xs"
                        : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <Field
              label="가입·활동 목적"
              hint="'의뢰 목적'만 선택하면 현장 출동 의뢰 알림톡 수신 대상에서 제외됩니다. 가입 후 내 정보에서 언제든 변경할 수 있습니다."
            >
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
                {ACTIVITY_PURPOSE_OPTIONS.map((option) => {
                  const selected = activityPurpose === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setActivityPurpose(option.value)}
                      className={`h-11 rounded-lg text-xs font-bold transition-colors sm:text-sm ${
                        selected
                          ? "bg-[#092044] text-white shadow-xs"
                          : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 rounded-lg border border-[#e5ebf1] bg-[#f8fafc] px-3 py-2 text-xs leading-5 text-[#122033]">
                {ACTIVITY_PURPOSE_OPTIONS.find((item) => item.value === activityPurpose)?.shortDesc}{" "}
                <span className="font-semibold text-[#092044]">
                  {ACTIVITY_PURPOSE_OPTIONS.find((item) => item.value === activityPurpose)?.alimtalkNote}
                </span>
              </p>
            </Field>

            <Field label="업체명" hint={memberType === "freelancer" ? "프리랜서는 업체명이 자동으로 입력됩니다." : undefined}>
              <input
                name="companyName"
                defaultValue={memberType === "freelancer" ? "프리랜서" : undefined}
                key={memberType}
                readOnly={memberType === "freelancer"}
                required={memberType === "company"}
                placeholder="예: 한빛포스"
                className={`${inputClass} ${memberType === "freelancer" ? "bg-[#f8fafc] text-[#5c6d7e]" : ""}`}
              />
            </Field>

            <Field label="담당자 이름">
              <input
                name="contactName"
                autoComplete="name"
                required
                placeholder="홍길동"
                className={inputClass}
              />
            </Field>

            <Field label="휴대전화번호" hint="의뢰 발생 시 알림톡을 수신할 번호입니다.">
              <input
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                required
                placeholder="01012345678"
                className={inputClass}
              />
            </Field>

            <Field label="기본 소재지">
              <input
                name="baseLocation"
                required
                placeholder="예: 경기 성남시 분당구"
                className={inputClass}
              />
            </Field>
          </section>

          {/* 2. 활동 가능 지역 선택 카드 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <RegionPicker value={regions} onChange={setRegions} />
          </section>

          {/* 3. 로그인 계정 정보 카드 */}
          <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              로그인 계정 정보
            </h2>

            <Field label="이메일" hint="로그인 아이디로 사용됩니다.">
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="name@company.co.kr"
                className={inputClass}
              />
            </Field>

            <Field label="비밀번호" hint="8자 이상 입력해 주세요.">
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                placeholder="8자 이상"
                className={inputClass}
              />
            </Field>

            <div className="rounded-xl border border-[#e5ebf1] bg-[#f8fafc] px-3.5 py-3 text-xs leading-5 text-[#5c6d7e]">
              가입 신청 직후 상태는 <strong className="font-bold text-[#092044]">승인 대기</strong>이며, 신규 가입 완료 시 기본 무료{" "}
              <strong className="font-bold text-[#092044]">{formatWon(INITIAL_SIGNUP_POINTS)}포인트</strong>가 지급됩니다. 관리자 승인 완료 후 의뢰 등록과 현장 수락이 가능합니다.
            </div>
          </section>
        </fieldset>

        <div className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          {showConsentWarning && !agreed ? (
            <p
              role="alert"
              className="mb-3 rounded-xl border border-[#f1c4c0] bg-[#fef5f4] px-3.5 py-2.5 text-xs font-semibold leading-5 text-[#b42318]"
            >
              상단 &lsquo;가입 전 필독 사항 안내&rsquo;의 &lsquo;위 모든 사항에 동의합니다.&rsquo;에 먼저 체크해 주세요.
            </p>
          ) : null}

          {agreed ? (
            <PrimaryButton type="submit" pending={pending}>
              가입 신청
            </PrimaryButton>
          ) : (
            <button
              type="button"
              aria-disabled="true"
              onClick={focusConsentCheckbox}
              className="flex h-13 w-full cursor-not-allowed items-center justify-center rounded-xl bg-[#092044]/35 text-base font-extrabold text-white transition"
            >
              가입 신청
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
