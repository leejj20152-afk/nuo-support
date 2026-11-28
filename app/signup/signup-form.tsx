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
      <div className="px-5 py-4">
        <Notice tone="ok">가입 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.</Notice>
      </div>
    );
  }

  return (
    <form
      className="space-y-5 px-5 py-4"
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
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["company", "업체 관계자"],
            ["freelancer", "개인 프리랜서"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setMemberType(value)}
            className={`h-14 rounded-2xl border text-sm font-bold ${
              memberType === value ? "border-navy bg-navy text-white" : "border-line bg-white text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <Field label="업체명" hint={memberType === "freelancer" ? "프리랜서는 업체명이 자동으로 들어갑니다." : undefined}>
        <input
          name="companyName"
          defaultValue={memberType === "freelancer" ? "프리랜서" : undefined}
          key={memberType}
          readOnly={memberType === "freelancer"}
          required={memberType === "company"}
          placeholder="예: 한빛포스"
          className={`${inputClass} ${memberType === "freelancer" ? "bg-paper text-mute" : ""}`}
        />
      </Field>
      <Field label="담당자 이름">
        <input name="contactName" autoComplete="name" required placeholder="홍길동" className={inputClass} />
      </Field>
      <Field label="휴대전화번호" hint="알림톡을 받을 번호입니다.">
        <input name="phone" type="tel" inputMode="numeric" autoComplete="tel" required placeholder="01012345678" className={inputClass} />
      </Field>
      <Field label="기본 소재지">
        <input name="baseLocation" required placeholder="예: 경기 성남시 분당구" className={inputClass} />
      </Field>
      <RegionPicker value={regions} onChange={setRegions} />
      <Field label="이메일" hint="로그인 아이디로 사용합니다.">
        <input name="email" type="email" autoComplete="email" required className={inputClass} />
      </Field>
      <Field label="비밀번호" hint="8자 이상">
        <input name="password" type="password" autoComplete="new-password" required minLength={8} className={inputClass} />
      </Field>
      <p className="text-xs leading-5 text-mute">가입 직후 상태는 승인 대기입니다. 승인 전에는 의뢰 등록과 수락이 되지 않습니다.</p>
      <PrimaryButton type="submit" pending={pending}>
        가입 신청
      </PrimaryButton>
    </form>
  );
}
