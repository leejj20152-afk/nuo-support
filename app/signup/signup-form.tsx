"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signUpWithForm } from "@/app/actions/auth";
import { CREW_AFFILIATION_NOTICE, type RegisteredBusinessHit } from "@/lib/crew";
import { searchBusinessesForCrew } from "@/app/actions/crew";
import { checkBusinessNumber } from "@/app/actions/business";
import { ActivitySchedulePicker } from "@/components/activity-schedule-picker";
import { AddressSearchModal } from "@/components/address-search-modal";
import { RegionPicker } from "@/components/region-picker";
import { Field, Modal, Notice, PrimaryButton, inputClass } from "@/components/ui";
import {
  SIGNUP_PURPOSE_NOTICE,
  hasSeenSignupPurposeNotice,
  markSignupPurposeNoticeSeen,
} from "@/lib/signup-notice";
import {
  formatBusinessNumber,
  formatLandlineOrPhone,
  formatWon,
} from "@/lib/format";
import {
  DEFAULT_ACTIVITY_SCHEDULE,
  normalizeActivitySchedule,
  type ActivitySchedule,
} from "@/lib/activity-schedule";
import { formatKilobytes, optimizeIdPhoto } from "@/lib/image-optimizer";
import { ACTIVITY_PURPOSE_OPTIONS, INITIAL_SIGNUP_POINTS } from "@/lib/points-constants";
import type { Region } from "@/lib/regions";
import type { ActivityPurpose, IdPhotoKind, MemberType } from "@/lib/types";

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
  const photoInputRef = useRef<HTMLInputElement>(null);
  const detailAddressRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [purposeNoticeOpen, setPurposeNoticeOpen] = useState(false);

  const [agreed, setAgreed] = useState(initialAgreed);
  const [noticesExpanded, setNoticesExpanded] = useState(!initialAgreed);
  const [showConsentWarning, setShowConsentWarning] = useState(false);

  const [memberType, setMemberType] = useState<MemberType>("company");
  const [activityPurpose, setActivityPurpose] = useState<ActivityPurpose>("both");
  const [businessNumber, setBusinessNumber] = useState("");
  const [businessCheck, setBusinessCheck] = useState<Awaited<ReturnType<typeof checkBusinessNumber>> | null>(null);
  const [businessCheckPending, startBusinessCheck] = useTransition();
  const [crewQuery, setCrewQuery] = useState("");
  const [crewHits, setCrewHits] = useState<RegisteredBusinessHit[]>([]);
  const [crewPick, setCrewPick] = useState<RegisteredBusinessHit | null>(null);
  const [crewPending, startCrewSearch] = useTransition();
  const [companyPhone, setCompanyPhone] = useState("");
  const [postcode, setPostcode] = useState("");
  const [companyAddress, setCompanyAddress] = useState("");
  const [companyAddressDetail, setCompanyAddressDetail] = useState("");
  const [addressModalOpen, setAddressModalOpen] = useState(false);

  const [regions, setRegions] = useState<Region[]>([]);
  const [activitySchedule, setActivitySchedule] = useState<ActivitySchedule>(DEFAULT_ACTIVITY_SCHEDULE);
  const [idPhotoKind, setIdPhotoKind] = useState<IdPhotoKind>("id_photo");
  const [uploadedKind, setUploadedKind] = useState<IdPhotoKind | null>(null);
  const [idPhotoFile, setIdPhotoFile] = useState<File | null>(null);
  const [idPhotoPreview, setIdPhotoPreview] = useState<string | null>(null);
  const [idPhotoInfo, setIdPhotoInfo] = useState("");
  const [idPhotoError, setIdPhotoError] = useState("");
  const [optimizingPhoto, setOptimizingPhoto] = useState(false);

  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [crewDone, setCrewDone] = useState<null | { needsEmailConfirm: boolean }>(null);
  const [pending, startTransition] = useTransition();

  const isFreelancer = memberType === "freelancer";
  const effectivePhotoKind: IdPhotoKind = isFreelancer ? "id_photo" : idPhotoKind;

  useEffect(() => {
    return () => {
      if (idPhotoPreview) URL.revokeObjectURL(idPhotoPreview);
    };
  }, [idPhotoPreview]);

  function clearPhoto(keepErrorMessage = "") {
    if (idPhotoPreview) URL.revokeObjectURL(idPhotoPreview);
    setIdPhotoFile(null);
    setIdPhotoPreview(null);
    setUploadedKind(null);
    setIdPhotoInfo("");
    setIdPhotoError(keepErrorMessage);
    if (photoInputRef.current) photoInputRef.current.value = "";
  }

  function handleMemberTypeSwitch(nextType: MemberType) {
    setMemberType(nextType);
    if (nextType === "freelancer") {
      setCrewPick(null);
      setIdPhotoKind("id_photo");
      if (uploadedKind === "company_logo") {
        clearPhoto("프리랜서 회원은 업체 로고를 사용할 수 없습니다. 본인 정면 증명사진을 업로드해 주세요.");
      }
    }
  }

  function handlePhotoKindSwitch(nextKind: IdPhotoKind) {
    if (isFreelancer) return;
    setIdPhotoKind(nextKind);
    if (idPhotoFile && uploadedKind && uploadedKind !== nextKind) {
      clearPhoto();
    } else {
      setIdPhotoError("");
    }
  }

  async function handlePhotoChange(file: File | null) {
    setIdPhotoError("");
    if (!file) return;
    setOptimizingPhoto(true);
    try {
      const result = await optimizeIdPhoto(file, {
        strictPortrait: isFreelancer || effectivePhotoKind === "id_photo",
        mode: effectivePhotoKind,
      });
      if (!result.ok) {
        setIdPhotoError(result.message);
        return;
      }
      if (idPhotoPreview) URL.revokeObjectURL(idPhotoPreview);
      const nextUrl = URL.createObjectURL(result.file);
      setIdPhotoFile(result.file);
      setIdPhotoPreview(nextUrl);
      setUploadedKind(effectivePhotoKind);
      setIdPhotoInfo(
        `${effectivePhotoKind === "company_logo" ? "업체 로고" : "증명사진"} ${result.width}×${result.height}px · ${formatKilobytes(result.bytes)} 검증 완료`,
      );
    } finally {
      setOptimizingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  }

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
    <>
      <form
        ref={formRef}
        className="w-full max-w-full space-y-4 overflow-x-clip px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!agreed) {
            focusConsentCheckbox();
            return;
          }
          if (!crewPick && !idPhotoFile) {
            const msg = isFreelancer
              ? "가입확인서 제출을 위해 프리랜서 본인 증명사진을 첨부해 주세요."
              : "가입확인서 제출을 위해 업체 관계자 증명사진 또는 업체 로고를 첨부해 주세요.";
            setIdPhotoError(msg);
            setError(msg);
            return;
          }
          if (isFreelancer && uploadedKind === "company_logo") {
            const msg = "프리랜서 회원은 본인 증명사진만 등록할 수 있습니다.";
            setIdPhotoError(msg);
            setError(msg);
            return;
          }
          if (
            !normalizeActivitySchedule(
              activitySchedule.days,
              activitySchedule.startHour,
              activitySchedule.endHour,
            )
          ) {
            setError("활동 요일을 1개 이상 선택하고, 시작·종료 시각이 다른 활동 시간대를 설정해 주세요.");
            return;
          }
          if (!hasSeenSignupPurposeNotice()) {
            setPurposeNoticeOpen(true);
            return;
          }

          const form = new FormData(event.currentTarget);
          const submitData = new FormData();
          submitData.set("memberType", memberType);
          submitData.set("activityPurpose", activityPurpose);
          submitData.set("companyName", crewPick?.companyName ?? String(form.get("companyName") ?? ""));
          submitData.set("businessNumber", isFreelancer ? "" : crewPick?.businessNumber ?? businessNumber);
          submitData.set("signupMode", crewPick ? "crew" : "primary");
          submitData.set("crewOwnerId", crewPick?.ownerId ?? "");
          submitData.set("jobTitle", String(form.get("jobTitle") ?? ""));
          submitData.set("contactName", String(form.get("contactName") ?? ""));
          submitData.set("phone", String(form.get("phone") ?? ""));
          submitData.set("companyPhone", companyPhone);
          submitData.set("postcode", postcode);
          submitData.set("companyAddress", companyAddress);
          submitData.set("companyAddressDetail", companyAddressDetail);
          submitData.set("idPhotoKind", effectivePhotoKind);
          submitData.set("email", String(form.get("email") ?? ""));
          submitData.set("password", String(form.get("password") ?? ""));
          submitData.set("regions", JSON.stringify(regions));
          submitData.set("activityDays", JSON.stringify(activitySchedule.days));
          submitData.set("activityStartHour", String(activitySchedule.startHour));
          submitData.set("activityEndHour", String(activitySchedule.endHour));
          submitData.set("agreedToTerms", String(agreed));
          if (idPhotoFile) submitData.set("idPhoto", idPhotoFile);

          setError("");
          startTransition(async () => {
            const result = await signUpWithForm(submitData);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            if (result.crewApplied) {
              setCrewDone({ needsEmailConfirm: result.needsEmailConfirm });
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

        {/* 0. 가입 전 필독 사항 안내 */}
        <section
          aria-labelledby="signup-required-notices-heading"
          className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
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
            className={`min-w-0 w-full max-w-full space-y-4 border-0 p-0 transition-opacity ${
              agreed ? "opacity-100" : "pointer-events-none select-none opacity-55"
            }`}
          >
            {/* 1. 회원 구분 및 사업장 정보 카드 */}
            <section className="overflow-hidden space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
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
                      onClick={() => handleMemberTypeSwitch(value)}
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

              {crewPick ? null : (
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
              )}

              {crewPick ? null : (
              <Field
                label="업체명"
                hint={isFreelancer ? "프리랜서는 업체명이 자동으로 입력됩니다." : undefined}
              >
                <input
                  name="companyName"
                  defaultValue={isFreelancer ? "프리랜서" : undefined}
                  key={memberType}
                  readOnly={isFreelancer}
                  required={!isFreelancer && !crewPick}
                  placeholder="예: 한빛포스"
                  className={`${inputClass} ${isFreelancer ? "bg-[#f8fafc] text-[#5c6d7e]" : ""}`}
                />
              </Field>
              )}

              {/* 업체명 아래 사업자번호 입력란 (프리랜서 선택 시 숨김·불필요 처리) */}
              {!isFreelancer ? (
                <>
                {crewPick ? null : (
                <Field
                  label="사업자번호"
                  hint="숫자 10자리를 입력하면 하이픈(-)이 자동 표시되며, 가입 시 국세청 사업자 상태(계속·휴업·폐업)를 확인합니다."
                >
                  <div className="flex min-w-0 gap-2">
                    <input
                      name="businessNumber"
                      inputMode="numeric"
                      required
                      value={businessNumber}
                      onChange={(event) => {
                        setBusinessNumber(formatBusinessNumber(event.target.value));
                        setBusinessCheck(null);
                      }}
                      placeholder="123-45-67890"
                      className={`${inputClass} min-w-0 flex-1 tabular-nums`}
                    />
                    <button
                      type="button"
                      disabled={businessCheckPending || businessNumber.replace(/\D/g, "").length !== 10}
                      onClick={() => {
                        startBusinessCheck(async () => {
                          setBusinessCheck(await checkBusinessNumber(businessNumber));
                        });
                      }}
                      className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[#092044] bg-white px-3.5 text-xs font-extrabold text-[#092044] active:bg-[#f8fafc] disabled:opacity-40 sm:text-sm"
                    >
                      {businessCheckPending ? "확인 중" : "사업자 확인"}
                    </button>
                  </div>
                  {businessCheck ? (
                    <p
                      role="status"
                      className={`mt-1.5 text-xs font-semibold leading-5 ${
                        businessCheck.status === "active"
                          ? "text-[#0f6b63]"
                          : businessCheck.status === "blocked"
                            ? "text-[#b42318]"
                            : "text-[#946c0a]"
                      }`}
                    >
                      {businessCheck.message}
                    </p>
                  ) : null}
                </Field>
                )}

                <Field
                  label="등록 사업자 검색 · 연대등록"
                  hint="이미 등록된 사업자번호는 일반 가입이 되지 않습니다. 사업자명 또는 사업자번호로 찾아 연대 직원으로 신청하세요."
                >
                  <div className="flex min-w-0 gap-2">
                    <input
                      value={crewQuery}
                      onChange={(event) => setCrewQuery(event.target.value)}
                      placeholder="사업자명 또는 사업자번호"
                      className={`${inputClass} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      disabled={crewPending || crewQuery.trim().length < 2}
                      onClick={() => {
                        startCrewSearch(async () => {
                          setCrewHits(await searchBusinessesForCrew(crewQuery));
                        });
                      }}
                      className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl border border-[#092044] bg-white px-3 text-xs font-extrabold text-[#092044] disabled:opacity-40"
                    >
                      {crewPending ? "검색 중" : "검색"}
                    </button>
                  </div>
                  {crewPick ? (
                    <div className="mt-2 rounded-xl border border-[#c89516]/45 bg-[#fdf8ed] px-3 py-2 text-xs leading-5 text-[#092044]">
                      <p className="font-extrabold">연대등록: {crewPick.companyName}</p>
                      <p className="tabular-nums">{formatBusinessNumber(crewPick.businessNumber)}</p>
                      <p className="mt-1 text-[#5c6d7e]">이름, 휴대전화, 직급과 로그인 계정만 입력하면 됩니다.</p>
                      <button
                        type="button"
                        onClick={() => setCrewPick(null)}
                        className="mt-1 font-bold text-[#5c6d7e] underline"
                      >
                        선택 해제
                      </button>
                    </div>
                  ) : null}
                  {crewHits.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                      {crewHits.map((hit) => (
                        <li key={hit.ownerId}>
                          <button
                            type="button"
                            onClick={() => {
                              setCrewPick(hit);
                              setBusinessNumber(formatBusinessNumber(hit.businessNumber));
                              setBusinessCheck(null);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#e3eaf0] bg-white px-3 py-2 text-left text-xs"
                          >
                            <span className="font-extrabold text-[#092044]">{hit.companyName}</span>
                            <span className="shrink-0 tabular-nums text-[#5c6d7e]">
                              {formatBusinessNumber(hit.businessNumber)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Field>
                </>
              ) : null}

              <Field label="직급" hint="대표, 직원, 동업자 등 사업장에서의 직급을 입력해 주세요.">
                <input
                  name="jobTitle"
                  required
                  maxLength={30}
                  placeholder="예: 대표, 기사, 동업자"
                  className={inputClass}
                />
              </Field>

              <Field label={crewPick ? "이름" : "담당자 이름"}>
                <input
                  name="contactName"
                  autoComplete="name"
                  required
                  placeholder="홍길동"
                  className={inputClass}
                />
              </Field>

              <Field label={crewPick ? "휴대전화" : "휴대전화번호"} hint={crewPick ? undefined : "의뢰 발생 시 알림톡을 수신할 번호입니다."}>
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

              {crewPick ? null : (
              <>
              <Field
                label="업체 전화번호"
                hint={
                  isFreelancer
                    ? "연락 가능한 직통·사무실 번호 또는 휴대전화번호를 입력해 주세요."
                    : "지역번호(02·031 등), 070, 대표번호(1588 등) 또는 직통 번호를 입력해 주세요."
                }
              >
                <input
                  name="companyPhone"
                  type="tel"
                  inputMode="numeric"
                  required
                  value={companyPhone}
                  onChange={(event) => setCompanyPhone(formatLandlineOrPhone(event.target.value))}
                  placeholder="02-1234-5678"
                  className={`${inputClass} tabular-nums`}
                />
              </Field>

              {/* 업체 주소지 (우편번호/도로명/지번 자동검색 + 세부주소지) */}
              <div className="min-w-0 space-y-2.5">
                <span className="block text-sm font-bold text-[#092044]">업체 주소지</span>

                <div className="flex w-full min-w-0 items-center gap-2">
                  <input
                    name="postcode"
                    value={postcode}
                    onChange={(event) => setPostcode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    readOnly
                    placeholder="우편번호"
                    aria-label="우편번호"
                    onClick={() => setAddressModalOpen(true)}
                    className="h-12 min-w-0 flex-1 cursor-pointer rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3.5 text-base text-[#122033] tabular-nums outline-none transition placeholder:text-sm sm:placeholder:text-base placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
                  />
                  <button
                    type="button"
                    aria-label="주소 검색 (도로명·지번)"
                    onClick={() => setAddressModalOpen(true)}
                    className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#092044] px-3.5 text-xs font-extrabold text-white transition active:bg-[#123163] sm:px-4 sm:text-sm"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="7" />
                      <path strokeLinecap="round" d="m20 20-3.5-3.5" />
                    </svg>
                    <span>
                      주소 검색<span className="hidden min-[380px]:inline"> (도로명·지번)</span>
                    </span>
                  </button>
                </div>

                <input
                  name="companyAddress"
                  required
                  value={companyAddress}
                  onChange={(event) => setCompanyAddress(event.target.value)}
                  onClick={() => setAddressModalOpen(true)}
                  placeholder="도로명 또는 지번 주소 선택"
                  aria-label="업체 기본 주소"
                  className={`${inputClass} cursor-pointer placeholder:text-sm sm:placeholder:text-base`}
                />

                <input
                  ref={detailAddressRef}
                  name="companyAddressDetail"
                  value={companyAddressDetail}
                  onChange={(event) => setCompanyAddressDetail(event.target.value)}
                  placeholder="세부주소 입력 (예: 3층 302호)"
                  aria-label="업체 세부주소지"
                  className={`${inputClass} placeholder:text-sm sm:placeholder:text-base`}
                />

                <p className="text-xs leading-5 text-[#5c6d7e]">
                  우편번호·도로명·지번 자동검색 후 동·층·호수 등 세부주소지를 함께 기재해 주세요.
                </p>
              </div>
              </>
              )}
            </section>

            {crewPick ? null : (
            <>
            {/* 1-2. 가입확인서 · 증명사진 / 업체 로고 업로드 카드 */}
            <section className="overflow-hidden space-y-3.5 rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                  {isFreelancer
                    ? "가입확인서 · 프리랜서 본인 증명사진"
                    : "가입확인서 · 업체 관계자 증명사진 / 업체 로고"}
                </h2>
                <span className="rounded-md border border-[#c89516]/40 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#092044]">
                  필수
                </span>
              </div>

              {!isFreelancer ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
                    <button
                      type="button"
                      onClick={() => handlePhotoKindSwitch("id_photo")}
                      className={`h-10 rounded-lg text-xs font-bold transition-colors ${
                        effectivePhotoKind === "id_photo"
                          ? "bg-[#092044] text-white shadow-xs"
                          : "text-[#5c6d7e] hover:text-[#092044]"
                      }`}
                    >
                      업체 관계자 증명사진
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePhotoKindSwitch("company_logo")}
                      className={`h-10 rounded-lg text-xs font-bold transition-colors ${
                        effectivePhotoKind === "company_logo"
                          ? "bg-[#092044] text-white shadow-xs"
                          : "text-[#5c6d7e] hover:text-[#092044]"
                      }`}
                    >
                      업체 로고로 대체
                    </button>
                  </div>
                  <p className="text-xs leading-5 text-[#5c6d7e]">
                    {effectivePhotoKind === "company_logo"
                      ? "관계자 증명사진이 없는 경우 업체 로고 이미지로 대체 제출할 수 있습니다. (원본 비율 유지 · 자동 최적화)"
                      : "관리자 가입 심사 및 현장 매칭 시 본인 확인용으로 사용됩니다. 증명사진이 없으면 상단에서 ‘업체 로고로 대체’를 선택할 수 있습니다."}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-2.5 text-xs leading-5 text-[#7a5608]">
                  <strong className="font-extrabold text-[#092044]">프리랜서 증명사진 전용 안내:</strong>{" "}
                  프리랜서는 로고 대체 없이 <strong className="font-bold text-[#092044]">세로형(3:4 등) 정면 본인 증명사진만</strong> 등록할 수 있으며, 로고·배너·문서·일반 스냅 사진은 등록이 자동 차단됩니다.
                </div>
              )}

              <div className="flex items-start gap-4">
                <div className="relative h-32 w-24 shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] bg-[#f8fafc] shadow-xs">
                  {idPhotoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={idPhotoPreview}
                      alt={
                        uploadedKind === "company_logo"
                          ? "업로드 업체 로고 미리보기"
                          : "업로드 증명사진 미리보기"
                      }
                      className={`h-full w-full ${
                        uploadedKind === "company_logo"
                          ? "bg-white object-contain p-1.5"
                          : "object-cover"
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[#7c8ea0]">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.6}
                        className="h-7 w-7"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="8.5" r="3.5" />
                        <path strokeLinecap="round" d="M5.5 19.5a6.5 6.5 0 0 1 13 0" />
                      </svg>
                      <span className="text-[10px] font-semibold leading-3.5">
                        {effectivePhotoKind === "company_logo" ? "업체 로고" : "3:4 증명사진"}
                      </span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => {
                      const selected = event.target.files?.[0] ?? null;
                      void handlePhotoChange(selected);
                    }}
                    className="hidden"
                  />

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={optimizingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      className="flex h-10 items-center justify-center rounded-xl bg-[#092044] px-3.5 text-xs font-bold text-white transition active:bg-[#123163] disabled:opacity-50"
                    >
                      {optimizingPhoto
                        ? "이미지 검증 · 최적화 중..."
                        : effectivePhotoKind === "company_logo"
                          ? idPhotoPreview
                            ? "업체 로고 변경"
                            : "업체 로고 선택"
                          : idPhotoPreview
                            ? "증명사진 변경"
                            : "증명사진 선택"}
                    </button>
                    {idPhotoPreview ? (
                      <button
                        type="button"
                        onClick={() => clearPhoto()}
                        className="flex h-10 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white px-3 text-xs font-bold text-[#5c6d7e] active:bg-[#f8fafc]"
                      >
                        삭제
                      </button>
                    ) : null}
                  </div>

                  {idPhotoInfo ? (
                    <p className="text-xs font-semibold text-[#0f6b63]">{idPhotoInfo}</p>
                  ) : (
                    <p className="text-[11px] leading-4 text-[#5c6d7e]">
                      JPG · PNG · WEBP 지원 (원본 15MB 이하)
                    </p>
                  )}

                  {idPhotoError ? (
                    <p role="alert" className="text-xs font-semibold leading-4.5 text-[#b42318]">
                      {idPhotoError}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="rounded-xl border border-[#e5ebf1] bg-[#f8fafc] px-3.5 py-2.5 text-[11px] leading-4.5 text-[#5c6d7e]">
                제출된 이미지는 비공개 보안 스토리지에 안전하게 보관되며, <strong className="font-bold text-[#092044]">관리자 승인 심사</strong> 및{" "}
                <strong className="font-bold text-[#092044]">실제 매칭이 성사된 의뢰자</strong>에게만 제한적으로 공개됩니다.
              </div>
            </section>

            {/* 2. 활동 가능 지역 선택 카드 */}
            <section className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
              <RegionPicker value={regions} onChange={setRegions} />
            </section>

            {/* 2-1. 활동 요일 · 시간대 설정 카드 */}
            <section className="overflow-hidden space-y-3.5 rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                  활동 요일 · 시간대
                </h2>
                <span className="rounded-md border border-[#c89516]/40 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#092044]">
                  필수
                </span>
              </div>
              <ActivitySchedulePicker value={activitySchedule} onChange={setActivitySchedule} />
              <p className="text-xs leading-5 text-[#5c6d7e]">
                의뢰 요청시간(당일긴급은 의뢰 등록 시각)이 설정한 요일·시간대에 포함될 때만 활동 지역 의뢰 알림톡을 받습니다. 가입 후 내 정보에서 변경할 수 있습니다.
              </p>
            </section>
            </>
            )}

            {/* 3. 로그인 계정 정보 카드 */}
            <section className="overflow-hidden space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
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

      {crewDone ? (
        <Modal
          title="귀속 가입 안내"
          body={CREW_AFFILIATION_NOTICE}
          actionLabel="확인"
          onClose={() => {
            const next = crewDone;
            setCrewDone(null);
            if (next.needsEmailConfirm) {
              setConfirming(true);
              return;
            }
            router.push("/me");
            router.refresh();
          }}
        />
      ) : null}

      {purposeNoticeOpen ? (
        <Modal
          title="가입 목적 선택 안내"
          body={SIGNUP_PURPOSE_NOTICE}
          actionLabel="확인하고 가입 신청"
          onClose={() => {
            setPurposeNoticeOpen(false);
            markSignupPurposeNoticeSeen();
            formRef.current?.requestSubmit();
          }}
        />
      ) : null}

      <AddressSearchModal
        open={addressModalOpen}
        onClose={() => setAddressModalOpen(false)}
        onSelect={({ postcode: nextZone, address }) => {
          setPostcode(nextZone);
          setCompanyAddress(address);
          setTimeout(() => {
            detailAddressRef.current?.focus();
          }, 80);
        }}
      />
    </>
  );
}
