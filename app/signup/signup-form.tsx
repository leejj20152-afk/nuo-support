"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { signUp } from "@/app/actions/auth";
import { RegionPicker } from "@/components/region-picker";
import { Field, Notice, PrimaryButton, inputClass } from "@/components/ui";
import type { Region } from "@/lib/regions";
import type { MemberType } from "@/lib/types";

export function SignupForm() {
  const router = useRouter();
  const [memberType, setMemberType] = useState<MemberType>("company");
  const [regions, setRegions] = useState<Region[]>([]);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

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
        const form = new FormData(event.currentTarget);
        setError("");
        startTransition(async () => {
          const result = await signUp({
            memberType,
            companyName: String(form.get("companyName") ?? ""),
            contactName: String(form.get("contactName") ?? ""),
            phone: String(form.get("phone") ?? ""),
            baseLocation: String(form.get("baseLocation") ?? ""),
            email: String(form.get("email") ?? ""),
            password: String(form.get("password") ?? ""),
            regions,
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

      {/* 3. 로그인 계정 정보 및 가입 신청 카드 */}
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
          가입 신청 직후 상태는 <strong className="font-bold text-[#092044]">승인 대기</strong>입니다. 관리자 승인 완료 후 의뢰 등록과 현장 수락이 가능합니다.
        </div>

        <PrimaryButton type="submit" pending={pending}>
          가입 신청
        </PrimaryButton>
      </section>
    </form>
  );
}
