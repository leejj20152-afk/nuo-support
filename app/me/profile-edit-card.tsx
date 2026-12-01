"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateMyProfile } from "@/app/actions/auth";
import { AddressSearchModal } from "@/components/address-search-modal";
import { RegionPicker } from "@/components/region-picker";
import { Field, Notice, inputClass } from "@/components/ui";
import { formatBusinessNumber, formatLandlineOrPhone } from "@/lib/format";
import type { Region } from "@/lib/regions";
import type { MemberType } from "@/lib/types";

export type EditableProfile = {
  memberType: MemberType;
  companyName: string;
  businessNumber: string | null;
  contactName: string;
  phone: string;
  companyPhone: string | null;
  postcode: string | null;
  companyAddress: string | null;
  companyAddressDetail: string | null;
  baseLocation: string;
};

export function ProfileEditCard({ profile, regions }: { profile: EditableProfile; regions: Region[] }) {
  const router = useRouter();
  const isFreelancer = profile.memberType === "freelancer";
  const detailAddressRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [addressModalOpen, setAddressModalOpen] = useState(false);

  const [companyName, setCompanyName] = useState(profile.companyName);
  const [businessNumber, setBusinessNumber] = useState(formatBusinessNumber(profile.businessNumber ?? ""));
  const [contactName, setContactName] = useState(profile.contactName);
  const [phone, setPhone] = useState(profile.phone);
  const [companyPhone, setCompanyPhone] = useState(formatLandlineOrPhone(profile.companyPhone ?? ""));
  const [postcode, setPostcode] = useState(profile.postcode ?? "");
  const [companyAddress, setCompanyAddress] = useState(profile.companyAddress ?? profile.baseLocation);
  const [companyAddressDetail, setCompanyAddressDetail] = useState(profile.companyAddressDetail ?? "");
  const [selectedRegions, setSelectedRegions] = useState<Region[]>(regions);

  function resetForm() {
    setCompanyName(profile.companyName);
    setBusinessNumber(formatBusinessNumber(profile.businessNumber ?? ""));
    setContactName(profile.contactName);
    setPhone(profile.phone);
    setCompanyPhone(formatLandlineOrPhone(profile.companyPhone ?? ""));
    setPostcode(profile.postcode ?? "");
    setCompanyAddress(profile.companyAddress ?? profile.baseLocation);
    setCompanyAddressDetail(profile.companyAddressDetail ?? "");
    setSelectedRegions(regions);
  }

  function handleSave() {
    setMessage(null);
    startTransition(async () => {
      const result = await updateMyProfile({
        companyName,
        businessNumber,
        contactName,
        phone,
        companyPhone,
        postcode,
        companyAddress,
        companyAddressDetail,
        regions: selectedRegions,
      });
      if (!result.ok) {
        setMessage({ tone: "danger", text: result.message });
        return;
      }
      setMessage({ tone: "ok", text: result.message });
      setEditing(false);
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">회원 정보 수정</h3>
        {!editing ? (
          <button
            type="button"
            onClick={() => {
              resetForm();
              setMessage(null);
              setEditing(true);
            }}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-[#092044] px-3.5 text-xs font-bold text-white active:bg-[#123163]"
          >
            정보 수정하기
          </button>
        ) : null}
      </div>
      {!editing ? (
        <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
          업체명·사업자번호·담당자·연락처·주소지·활동 가능 지역을 직접 수정할 수 있습니다. 회원 유형과 이메일은 변경할 수 없습니다.
        </p>
      ) : null}
      {message ? (
        <div className="mt-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      ) : null}

      {editing ? (
        <div className="mt-4 space-y-4">
          <Field label="업체명" hint={isFreelancer ? "프리랜서는 업체명이 '프리랜서'로 고정됩니다." : undefined}>
            <input
              value={isFreelancer ? "프리랜서" : companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              readOnly={isFreelancer}
              maxLength={80}
              className={`${inputClass} ${isFreelancer ? "bg-[#f8fafc] text-[#5c6d7e]" : ""}`}
            />
          </Field>

          {!isFreelancer ? (
            <Field label="사업자번호" hint="숫자 10자리를 입력하면 하이픈(-)이 자동 표시됩니다.">
              <input
                inputMode="numeric"
                value={businessNumber}
                onChange={(event) => setBusinessNumber(formatBusinessNumber(event.target.value))}
                placeholder="123-45-67890"
                className={`${inputClass} tabular-nums`}
              />
            </Field>
          ) : null}

          <Field label="담당자 이름">
            <input
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              autoComplete="name"
              maxLength={40}
              className={inputClass}
            />
          </Field>

          <Field label="휴대전화번호" hint="의뢰 발생 시 알림톡을 수신할 번호입니다.">
            <input
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value.replace(/[^\d-]/g, "").slice(0, 13))}
              placeholder="01012345678"
              className={`${inputClass} tabular-nums`}
            />
          </Field>

          <Field label="업체 전화번호" hint="지역번호(02·031 등), 070, 대표번호 또는 직통·휴대전화번호를 입력해 주세요.">
            <input
              type="tel"
              inputMode="numeric"
              value={companyPhone}
              onChange={(event) => setCompanyPhone(formatLandlineOrPhone(event.target.value))}
              placeholder="02-1234-5678"
              className={`${inputClass} tabular-nums`}
            />
          </Field>

          <div className="min-w-0 space-y-2.5">
            <span className="block text-sm font-bold text-[#092044]">업체 주소지</span>
            <div className="flex w-full min-w-0 items-center gap-2">
              <input
                value={postcode}
                readOnly
                placeholder="우편번호"
                aria-label="우편번호"
                onClick={() => setAddressModalOpen(true)}
                className={`${inputClass} min-w-0 flex-1 cursor-pointer bg-[#f8fafc] tabular-nums`}
              />
              <button
                type="button"
                onClick={() => setAddressModalOpen(true)}
                className="inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[#092044] px-3.5 text-xs font-extrabold text-white active:bg-[#123163] sm:text-sm"
              >
                주소 검색
              </button>
            </div>
            <input
              value={companyAddress}
              onChange={(event) => setCompanyAddress(event.target.value)}
              placeholder="도로명 또는 지번 주소"
              aria-label="업체 기본 주소"
              maxLength={160}
              className={inputClass}
            />
            <input
              ref={detailAddressRef}
              value={companyAddressDetail}
              onChange={(event) => setCompanyAddressDetail(event.target.value)}
              placeholder="세부주소 입력 (예: 3층 302호)"
              aria-label="업체 세부주소지"
              maxLength={120}
              className={inputClass}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-bold text-[#092044]">활동 가능 지역</span>
            <p className="text-xs leading-5 text-[#5c6d7e]">선택한 지역의 의뢰가 &lsquo;내 지역 의뢰&rsquo;와 알림톡 수신 대상에 반영됩니다.</p>
            <RegionPicker value={selectedRegions} onChange={setSelectedRegions} />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                resetForm();
                setMessage(null);
                setEditing(false);
              }}
              className="flex h-12 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#122033] active:bg-[#f8fafc] disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={handleSave}
              className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163] disabled:opacity-50"
            >
              {pending ? "저장 중..." : "저장하기"}
            </button>
          </div>
        </div>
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
    </section>
  );
}
