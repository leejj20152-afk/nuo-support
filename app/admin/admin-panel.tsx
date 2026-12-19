"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewMember, adminWithdrawMember, saveBanner } from "@/app/actions/admin";
import { suspendMember, unsuspendMember } from "@/app/actions/admin-suspension";
import { grantMemberAdPermission } from "@/app/actions/ads";
import { BannerSlot } from "@/components/banner-slot";
import { ModalPortal } from "@/components/modal-portal";
import { Notice, inputClass } from "@/components/ui";
import {
  ADMIN_MEMBER_NORMAL_WITHDRAW_CONFIRM,
  ADMIN_MEMBER_PERMANENT_WITHDRAW_CONFIRM,
} from "@/lib/admin-constants";
import { AD_DURATION_MONTHS_LIST, MAX_HOME_AD_SLIDES } from "@/lib/ads-constants";
import {
  formatBusinessNumber,
  formatDateDot,
  formatLandlineOrPhone,
  formatPhone,
  normalizeBusinessNumber,
  shortSido,
} from "@/lib/format";
import { crewStatusLabel, type CrewMemberRecord } from "@/lib/crew";
import { activityPurposeLabel } from "@/lib/activity-purpose";
import type {
  AdDurationMonths,
  AdPermission,
  Banner,
  MemberStatus,
  ProfileWithRegions,
} from "@/lib/types";

type MemberListFilter = MemberStatus | "withdrawn" | "suspended" | "all";

function isWithdrawnMember(member: ProfileWithRegions) {
  return Boolean(member.withdrawn_at) || member.base_location === "탈퇴회원";
}

function matchesMemberStatus(member: ProfileWithRegions, filter: MemberListFilter) {
  const withdrawn = isWithdrawnMember(member);
  if (filter === "all") return true;
  if (filter === "withdrawn") return withdrawn;
  if (withdrawn) return false;
  if (filter === "suspended") return Boolean(member.suspended_at);
  if (member.suspended_at) return false;
  return member.status === filter;
}

function matchesMemberQuery(member: ProfileWithRegions, query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  if (member.company_name.toLowerCase().includes(text)) return true;
  const queryDigits = text.replace(/\D/g, "");
  if (!queryDigits) return false;
  const businessDigits = normalizeBusinessNumber(member.business_number ?? "");
  return businessDigits.length > 0 && businessDigits.includes(queryDigits);
}

function memberStateView(member: ProfileWithRegions) {
  if (isWithdrawnMember(member)) {
    if (member.permanently_blocked) {
      return {
        label: "영구탈퇴",
        className: "border border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]",
      };
    }
    return {
      label: "탈퇴",
      className: "border border-[#d5dde6] bg-[#f4f7fa] text-[#3d4f63]",
    };
  }
  if (member.suspended_at) {
    return {
      label: "이용정지",
      className: "border border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]",
    };
  }
  if (member.status === "approved") {
    return {
      label: "승인 완료",
      className: "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]",
    };
  }
  if (member.status === "rejected") {
    return {
      label: "가입 거절",
      className: "border border-[#f1c4c0] bg-[#fef5f4] text-[#b42318]",
    };
  }
  return {
    label: "승인 대기",
    className: "border border-[#c89516]/40 bg-[#fdf8ed] text-[#7a5608]",
  };
}

function businessVerifyView(member: ProfileWithRegions) {
  if (member.member_type !== "company") {
    return { label: "사업자 검증 없음", className: "border border-[#dfe6ee] bg-white text-[#5c6d7e]" };
  }
  if (member.business_verify_status === "verified") {
    return { label: "국세청 확인", className: "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]" };
  }
  if (member.business_verify_status === "check_failed") {
    return { label: "조회 실패", className: "border border-[#c89516]/40 bg-[#fdf8ed] text-[#7a5608]" };
  }
  if (member.business_verify_status === "unverified") {
    return { label: "조회 미설정", className: "border border-[#c89516]/40 bg-[#fdf8ed] text-[#7a5608]" };
  }
  return { label: "확인 기록 없음", className: "border border-[#dfe6ee] bg-white text-[#5c6d7e]" };
}

export function AdminPanel({
  members,
  banners,
  adPermissions,
  activeSlideCount,
  adsSchemaMissing,
  nowMs,
  crewByOwner,
  crewAsMember,
}: {
  members: ProfileWithRegions[];
  banners: Banner[];
  adPermissions: Record<string, AdPermission>;
  activeSlideCount: number;
  adsSchemaMissing: boolean;
  nowMs: number;
  crewByOwner: Record<string, CrewMemberRecord[]>;
  crewAsMember: Record<string, CrewMemberRecord>;
}) {
  const [filter, setFilter] = useState<MemberListFilter>("pending");
  const [query, setQuery] = useState("");
  const statusMatched = members.filter((member) => matchesMemberStatus(member, filter));
  const visible = statusMatched.filter((member) => matchesMemberQuery(member, query));
  const counts = {
    pending: members.filter((member) => matchesMemberStatus(member, "pending")).length,
    approved: members.filter((member) => matchesMemberStatus(member, "approved")).length,
    rejected: members.filter((member) => matchesMemberStatus(member, "rejected")).length,
    withdrawn: members.filter((member) => matchesMemberStatus(member, "withdrawn")).length,
    suspended: members.filter((member) => matchesMemberStatus(member, "suspended")).length,
    all: members.length,
  };
  const top = banners.find((banner) => banner.slot === "top") ?? null;
  const bottom = banners.find((banner) => banner.slot === "bottom") ?? null;

  return (
    <div className="space-y-4 px-4 py-4">
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">의뢰 관리</p>
        <h2 className="mt-1.5 text-base font-extrabold text-[#092044]">전체 의뢰 조회 · 영구삭제</h2>
        <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
          요청중·진행중·작업완료 의뢰를 모두 조회하고, 중복·허위 의뢰 등을 관리자 권한으로 영구삭제합니다.
        </p>
        <Link
          href="/admin/jobs"
          prefetch
          className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white active:bg-[#123163]"
        >
          의뢰 관리 · 영구삭제
        </Link>
      </section>

      {/* 최상단 슬라이드 광고 배너 관리 바로가기 카드 */}
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <div>
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            홈 슬라이드 광고
          </p>
          <h2 className="mt-1.5 text-base font-extrabold text-[#092044]">
            홈 상단 슬라이드 광고 · 랜딩페이지
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
            현재 활성 슬라이드 {activeSlideCount} / 최대 {MAX_HOME_AD_SLIDES}페이지 · 약 4초 자동 전환
          </p>
        </div>
        {adsSchemaMissing ? (
          <div className="mt-3">
            <Notice tone="warn">
              Supabase SQL Editor에서 `supabase/migrate-ads.sql`을 실행하면 슬라이드 광고 DB와 일반회원 권한 기능이 활성화됩니다.
            </Notice>
          </div>
        ) : null}
        <Link
          href="/ads/manage"
          prefetch
          className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white active:bg-[#123163]"
        >
          슬라이드 광고 등록 · 전체 관리
        </Link>
      </section>

      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">홈 POS 소식</p>
        <h2 className="mt-1.5 text-base font-extrabold text-[#092044]">뉴스 · 이슈 한 줄 티커</h2>
        <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
          헤더와 광고 배너 사이에 한 줄로 보이고, 앞 5개가 약 5초마다 아래로 넘어갑니다.
        </p>
        <Link
          href="/admin/news"
          prefetch
          className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white active:bg-[#123163]"
        >
          POS 소식 관리
        </Link>
      </section>

      <section id="member-approvals" className="scroll-mt-4 space-y-3">
        <div>
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">가입 회원</p>
          <h2 className="mt-1.5 text-base font-extrabold text-[#092044]">회원 목록 · 승인 · 탈퇴</h2>
          <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
            사업자명 또는 사업자번호로 바로 검색합니다. 번호는 하이픈을 넣거나 숫자 10자리만 입력해도 같은 회원으로 찾습니다.
          </p>
        </div>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="사업자명 또는 사업자번호"
          aria-label="사업자명 또는 사업자번호 검색"
          className={inputClass}
        />
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1 text-[11px] font-bold shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          {(
            [
              ["pending", "대기"],
              ["approved", "승인"],
              ["rejected", "거절"],
              ["suspended", "정지"],
              ["withdrawn", "탈퇴"],
              ["all", "전체"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`h-9 rounded-lg transition-colors ${
                filter === value ? "bg-[#092044] text-white" : "text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              {label} {counts[value]}
            </button>
          ))}
        </div>
        <p className="text-xs font-semibold text-[#5c6d7e]">
          {query.trim() ? `검색 결과 ${visible.length}명` : `표시 ${visible.length}명`}
        </p>
      </section>

      {visible.length === 0 ? (
        <Notice>{query.trim() ? "검색 조건에 맞는 회원이 없습니다." : "표시할 회원이 없습니다."}</Notice>
      ) : null}

      {visible.map((member) => (
        <MemberCard
          key={member.id}
          member={member}
          adPermission={adPermissions[member.id] ?? null}
          crew={crewByOwner[member.id] ?? []}
          crewAffiliation={crewAsMember[member.id] ?? null}
          nowMs={nowMs}
        />
      ))}

      <section className="space-y-3 pt-2">
        <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          보조 텍스트 배너
        </h2>
        <p className="text-xs leading-5 text-[#5c6d7e]">기존 상·하단 공지형 슬롯 데이터를 관리합니다.</p>
        <BannerEditor banner={top} slot="top" label="상단 배너" />
        <BannerEditor banner={bottom} slot="bottom" label="하단 배너" />
      </section>
    </div>
  );
}

function MemberCard({
  member,
  adPermission,
  crew,
  crewAffiliation,
  nowMs,
}: {
  member: ProfileWithRegions;
  adPermission: AdPermission | null;
  crew: CrewMemberRecord[];
  crewAffiliation: CrewMemberRecord | null;
  nowMs: number;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [permMessage, setPermMessage] = useState("");
  const [months, setMonths] = useState<AdDurationMonths>(adPermission?.duration_months ?? 1);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(false);
  const [withdrawMode, setWithdrawMode] = useState<"normal" | "permanent" | null>(null);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [unsuspendOpen, setUnsuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState("");
  const [pending, startTransition] = useTransition();
  const regions = member.profile_regions ?? [];
  const hasIdPhoto = Boolean(member.id_photo_path);
  const withdrawn = isWithdrawnMember(member);
  const canReview = !member.is_admin && !withdrawn && member.status === "pending";
  // 연대 가입자는 최초가입자 승인만으로 진행되므로, 대기 중에는 관리자가 승인할 수 없고 거절만 가능합니다.
  const crewAwaitingOwner = crewAffiliation?.status === "pending" && member.status === "pending";
  const canWithdraw = !member.is_admin && !withdrawn;
  const suspended = Boolean(member.suspended_at);
  const canSuspend = !member.is_admin && !withdrawn && !suspended;
  const canUnsuspend = !member.is_admin && !withdrawn && suspended;
  const businessDigits = normalizeBusinessNumber(member.business_number ?? "");
  const canPermanent = canWithdraw && businessDigits.length === 10;

  const permExpired = adPermission ? Date.parse(adPermission.expires_at) <= nowMs : false;
  const permActive = Boolean(
    adPermission && adPermission.enabled && !permExpired && Date.parse(adPermission.starts_at) <= nowMs,
  );

  function review(status: "approved" | "rejected") {
    setError("");
    startTransition(async () => {
      const result = await reviewMember(member.id, status);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.refresh();
    });
  }

  function updateAdPermission(enabled: boolean) {
    setError("");
    setPermMessage("");
    startTransition(async () => {
      const result = await grantMemberAdPermission({
        profileId: member.id,
        durationMonths: months,
        enabled,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPermMessage(
        enabled
          ? `광고 배너 권한(${months}개월)을 부여했습니다.`
          : "광고 배너 권한을 해제했습니다.",
      );
      router.refresh();
    });
  }

  return (
    <article className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {hasIdPhoto ? (
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              title="증명사진 크게 보기"
              className="group relative h-20 w-15 shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] bg-[#f8fafc] shadow-xs"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/id-photo/${member.id}`}
                alt={
                  member.id_photo_kind === "company_logo"
                    ? `${member.company_name} 업체 로고`
                    : `${member.contact_name} 증명사진`
                }
                className={`h-full w-full transition-transform group-hover:scale-105 ${
                  member.id_photo_kind === "company_logo"
                    ? "bg-white object-contain p-1"
                    : "object-cover"
                }`}
              />
              <span className="absolute inset-x-0 bottom-0 bg-[#092044]/75 py-0.5 text-center text-[9px] font-bold text-white">
                확대
              </span>
            </button>
          ) : (
            <div className="flex h-20 w-15 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-1 text-center text-[10px] font-semibold text-[#7c8ea0]">
              사진
              <br />
              미등록
            </div>
          )}
          <div>
            {member.member_type === "company" && member.business_number ? (
              <button type="button" onClick={() => setCrewOpen((open) => !open)} className="text-left">
                <p className="text-xs font-semibold text-[#5c6d7e]">업체 관계자</p>
                <h3 className="mt-1 text-lg font-extrabold text-[#092044]">{member.company_name}</h3>
                <p className="text-sm text-[#5c6d7e]">{member.contact_name}</p>
                <p className="mt-1 text-[11px] font-extrabold text-[#c89516]">
                  연대 직원 {crew.length}명 {crewOpen ? "접기" : "보기"}
                </p>
              </button>
            ) : (
              <>
                <p className="text-xs font-semibold text-[#5c6d7e]">
                  {member.member_type === "freelancer" ? "개인 프리랜서" : "업체 관계자"}
                </p>
                <h3 className="mt-1 text-lg font-extrabold text-[#092044]">{member.company_name}</h3>
                <p className="text-sm text-[#5c6d7e]">{member.contact_name}</p>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <MemberStatePill member={member} />
          <BusinessVerifyPill member={member} />
        </div>
      </div>

      {crewOpen && member.member_type === "company" && member.business_number ? (
        <div className="mt-3 rounded-xl border border-[#e8eef3] bg-[#f8fafc] p-3">
          <p className="text-xs font-extrabold text-[#092044]">연대 직원</p>
          {crew.length === 0 ? (
            <p className="mt-1 text-xs text-[#5c6d7e]">등록된 연대 직원이 없습니다.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {crew.map((person) => (
                <li key={person.id} className="text-xs leading-5 text-[#122033]">
                  <span className="font-extrabold">{person.memberName}</span> · {person.jobTitle} ·{" "}
                  {crewStatusLabel(person.status)} · {person.liabilityAgreed ? "연대책임 동의" : "동의 전"}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {photoOpen && hasIdPhoto ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center px-4">
            <div
              aria-hidden="true"
              onClick={() => setPhotoOpen(false)}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/75 backdrop-blur-[2px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="증명사진 상세 확인"
              className="pointer-events-auto relative z-10 w-full max-w-xs overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-2xl"
            >
            <div className="flex items-center justify-between gap-2 pb-3">
              <div>
                <p className="text-xs font-bold text-[#c89516]">
                  {member.id_photo_kind === "company_logo"
                    ? "가입확인서 · 업체 로고"
                    : "가입확인서 · 증명사진"}
                </p>
                <p className="text-sm font-extrabold text-[#092044]">
                  {member.company_name} · {member.contact_name}
                </p>
              </div>
              <MemberStatePill member={member} />
            </div>
            <div className="aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#dfe6ee] bg-[#f8fafc]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/id-photo/${member.id}`}
                alt={
                  member.id_photo_kind === "company_logo"
                    ? `${member.company_name} 업체 로고 원본`
                    : `${member.contact_name} 증명사진 원본`
                }
                className={`h-full w-full ${
                  member.id_photo_kind === "company_logo"
                    ? "bg-white object-contain p-3"
                    : "object-cover"
                }`}
              />
            </div>
            <button
              type="button"
              onClick={() => setPhotoOpen(false)}
              className="mt-3.5 flex h-11 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white"
            >
              닫기
            </button>
            </div>
          </div>
        </ModalPortal>
      ) : null}
      <dl className="mt-3 space-y-1.5 border-t border-[#e8eef3] pt-3 text-sm">
        {member.member_type === "company" && member.business_number ? (
          <div className="flex justify-between gap-3">
            <dt className="text-[#5c6d7e]">사업자번호</dt>
            <dd className="font-semibold tabular-nums text-[#122033]">
              {formatBusinessNumber(member.business_number)}
            </dd>
          </div>
        ) : null}
        {member.member_type === "company" ? (
          <div className="flex justify-between gap-3">
            <dt className="text-[#5c6d7e]">사업자 상태</dt>
            <dd
              className={`text-right text-xs font-bold ${
                member.business_verify_status === "verified" ? "text-[#0f6b63]" : "text-[#946c0a]"
              }`}
            >
              {member.business_verify_status === "verified"
                ? "국세청 확인 완료 (계속사업자)"
                : member.business_verify_status === "check_failed"
                  ? "자동 조회 실패 · 승인 전 직접 확인 필요"
                  : member.business_verify_status === "unverified"
                    ? "자동 조회 미설정 · 승인 전 직접 확인 필요"
                    : "확인 기록 없음 (기존 가입)"}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt className="text-[#5c6d7e]">휴대전화</dt>
          <dd className="font-semibold tabular-nums text-[#122033]">{formatPhone(member.phone)}</dd>
        </div>
        {member.company_phone ? (
          <div className="flex justify-between gap-3">
            <dt className="text-[#5c6d7e]">업체 전화번호</dt>
            <dd className="font-semibold tabular-nums text-[#122033]">
              {formatLandlineOrPhone(member.company_phone)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt className="shrink-0 text-[#5c6d7e]">업체 주소지</dt>
          <dd className="text-right font-semibold text-[#122033]">
            {member.company_address
              ? [
                  member.postcode ? `(${member.postcode})` : "",
                  member.company_address,
                  member.company_address_detail ?? "",
                ]
                  .filter(Boolean)
                  .join(" ")
              : member.base_location}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[#5c6d7e]">가입 목적</dt>
          <dd className="text-right font-semibold text-[#092044]">{activityPurposeLabel(member.activity_purpose)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-[#5c6d7e]">
        {regions.length === 0
          ? "활동 지역 없음"
          : regions.map((region) => `${shortSido(region.sido)} ${region.sigungu}`).join(" · ")}
      </p>
      {error ? <p className="mt-2 text-sm text-[#b42318]">{error}</p> : null}
      {permMessage ? <p className="mt-2 text-xs font-semibold text-[#0f6b63]">{permMessage}</p> : null}

      {crewAffiliation && !withdrawn ? (
        <div className="mt-3 rounded-xl border border-[#ecd9a6] bg-[#fffaf0] px-3 py-2.5 text-xs leading-5 text-[#122033]">
          <p className="font-extrabold text-[#092044]">
            연대 가입자 · {crewAffiliation.companyName} 소속 · {crewAffiliation.jobTitle}
          </p>
          <p className="mt-0.5">
            {crewAffiliation.status === "pending"
              ? "귀속 가입자 승인은 최초가입자의 승인과 연대책임 동의로만 진행됩니다. 관리자 승인은 사용할 수 없고, 부적합한 신청만 거절할 수 있습니다."
              : "최초가입자가 연대책임에 동의하고 승인했습니다."}
          </p>
        </div>
      ) : null}

      {member.status === "pending" && member.prior_suspension_match ? (
        <div className="mt-3 rounded-xl border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2.5 text-xs font-extrabold leading-5 text-[#b42318]">
          과거 이용정지 이력과 동일한 연락처/사업자번호입니다
        </div>
      ) : null}

      {suspended && member.suspended_reason ? (
        <div className="mt-3 rounded-xl border border-[#f1c4c0] bg-[#fef5f4] px-3 py-2.5 text-xs leading-5 text-[#7a1f18]">
          <p className="font-extrabold">관리자 전용 정지 사유</p>
          <p className="mt-1 break-keep">{member.suspended_reason}</p>
        </div>
      ) : null}

      {canReview ? (
        crewAwaitingOwner ? (
          <div className="mt-4">
            <button
              type="button"
              disabled={pending}
              onClick={() => review("rejected")}
              className="h-11 w-full rounded-xl border border-[#f1c4c0] bg-white text-sm font-bold text-[#b42318] disabled:opacity-50"
            >
              연대 신청 거절
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => review("approved")}
              className="h-11 rounded-xl bg-[#092044] text-sm font-bold text-white disabled:opacity-50"
            >
              승인
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => review("rejected")}
              className="h-11 rounded-xl border border-[#f1c4c0] bg-white text-sm font-bold text-[#b42318] disabled:opacity-50"
            >
              거절
            </button>
          </div>
        )
      ) : null}

      {canSuspend ? (
        <div className="mt-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setError("");
              setSuspendReason("");
              setSuspendOpen(true);
            }}
            className="h-11 w-full rounded-xl border border-[#f1c4c0] bg-white text-sm font-bold text-[#b42318] disabled:opacity-50"
          >
            이용정지(제명)
          </button>
        </div>
      ) : null}

      {canUnsuspend ? (
        <div className="mt-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setError("");
              setUnsuspendOpen(true);
            }}
            className="h-11 w-full rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] disabled:opacity-50"
          >
            정지 해제
          </button>
        </div>
      ) : null}

      {canWithdraw ? (
        <div className="mt-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setError("");
                setWithdrawMode("normal");
              }}
              className="h-11 rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] disabled:opacity-50"
            >
              일반탈퇴
            </button>
            <button
              type="button"
              disabled={pending || !canPermanent}
              onClick={() => {
                setError("");
                setWithdrawMode("permanent");
              }}
              className="h-11 rounded-xl border border-[#f1c4c0] bg-white text-sm font-bold text-[#b42318] disabled:opacity-50"
            >
              영구탈퇴
            </button>
          </div>
          {canPermanent ? null : (
            <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
              사업자번호가 없는 회원은 영구탈퇴 대신 일반탈퇴를 사용합니다. 일반탈퇴 후에는 같은 번호로 다시 가입할 수 있습니다.
            </p>
          )}
        </div>
      ) : null}

      {suspendOpen ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pending) setSuspendOpen(false);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/55 backdrop-blur-[1px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="member-suspend-title"
              className="pointer-events-auto relative z-10 w-full max-w-md rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-2xl"
            >
              <h2 id="member-suspend-title" className="text-base font-extrabold text-[#092044]">
                이용정지(제명)
              </h2>
              <p className="mt-2 break-keep text-sm leading-6 text-[#334155]">
                정지 사유는 관리자만 볼 수 있습니다. 정지 즉시 승인 상태가 해제되고 직거래 게시물이 일반 회원에게 숨겨집니다.
              </p>
              <label className="mt-3 block">
                <span className="mb-1.5 block text-xs font-bold text-[#092044]">내부 사유</span>
                <textarea
                  value={suspendReason}
                  maxLength={500}
                  onChange={(event) => setSuspendReason(event.target.value)}
                  className="min-h-24 w-full rounded-xl border border-[#dfe6ee] px-3 py-2 text-sm text-[#122033] outline-none focus:border-[#092044]"
                />
              </label>
              {error ? <p className="mt-2 text-sm text-[#b42318]">{error}</p> : null}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setSuspendOpen(false)}
                  className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] text-sm font-bold text-[#5c6d7e] disabled:opacity-50"
                >
                  닫기
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setError("");
                    startTransition(async () => {
                      const result = await suspendMember(member.id, suspendReason);
                      if (!result.ok) {
                        setError(result.message);
                        return;
                      }
                      setSuspendOpen(false);
                      setSuspendReason("");
                      router.refresh();
                    });
                  }}
                  className="flex h-11 items-center justify-center rounded-xl bg-[#b42318] text-sm font-extrabold text-white disabled:opacity-50"
                >
                  {pending ? "처리 중..." : "이용정지"}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {unsuspendOpen ? (
        <ModalPortal>
          <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:items-center sm:pb-0">
            <div
              aria-hidden="true"
              onClick={() => {
                if (!pending) setUnsuspendOpen(false);
              }}
              className="pointer-events-auto fixed inset-0 bg-[#092044]/55 backdrop-blur-[1px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="member-unsuspend-title"
              className="pointer-events-auto relative z-10 w-full max-w-md rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-2xl"
            >
              <h2 id="member-unsuspend-title" className="text-base font-extrabold text-[#092044]">
                정지 해제
              </h2>
              <p className="mt-2 break-keep text-sm leading-6 text-[#334155]">
                정지를 해제하면 승인 상태로 복구됩니다. 과거 정지 이력은 관리자 화면에만 남습니다.
              </p>
              {error ? <p className="mt-2 text-sm text-[#b42318]">{error}</p> : null}
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setUnsuspendOpen(false)}
                  className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] text-sm font-bold text-[#5c6d7e] disabled:opacity-50"
                >
                  닫기
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setError("");
                    startTransition(async () => {
                      const result = await unsuspendMember(member.id);
                      if (!result.ok) {
                        setError(result.message);
                        return;
                      }
                      setUnsuspendOpen(false);
                      router.refresh();
                    });
                  }}
                  className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white disabled:opacity-50"
                >
                  {pending ? "처리 중..." : "정지 해제"}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      ) : null}

      {withdrawMode ? (
        <WithdrawConfirmModal
          member={member}
          mode={withdrawMode}
          pending={pending}
          error={error}
          onClose={() => {
            if (!pending) setWithdrawMode(null);
          }}
          onConfirm={(confirmText, reason) => {
            const mode = withdrawMode;
            setError("");
            startTransition(async () => {
              const result = await adminWithdrawMember(member.id, mode, confirmText, reason);
              if (!result.ok) {
                setError(result.message);
                return;
              }
              setWithdrawMode(null);
              router.refresh();
            });
          }}
        />
      ) : null}

      {!member.is_admin && !withdrawn ? (
          <div className="mt-3.5 rounded-xl border border-[#e3eaf0] bg-[#f8fafc] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#092044]">광고 배너 권한 (1~6개월)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  permActive
                    ? "border border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
                    : adPermission && permExpired && adPermission.enabled
                      ? "border border-[#c89516]/40 bg-[#fdf8ed] text-[#7a5608]"
                      : "border border-[#dfe6ee] bg-white text-[#5c6d7e]"
                }`}
              >
                {permActive
                  ? `활성 (~${formatDateDot(adPermission!.expires_at)})`
                  : adPermission && permExpired && adPermission.enabled
                    ? "기간 만료(자동 숨김)"
                    : "권한 없음"}
              </span>
            </div>

            <div className="mt-2.5 flex items-center gap-2">
              <select
                value={months}
                onChange={(event) => setMonths(Number(event.target.value) as AdDurationMonths)}
                disabled={pending}
                className="h-10 flex-1 rounded-lg border border-[#dfe6ee] bg-white px-2.5 text-sm font-semibold text-[#122033] outline-none focus:border-[#092044]"
              >
                {AD_DURATION_MONTHS_LIST.map((m) => (
                  <option key={m} value={m}>
                    {m}개월 부여
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={pending}
                onClick={() => updateAdPermission(true)}
                className="h-10 shrink-0 rounded-lg bg-[#092044] px-3.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {permActive ? "기간 갱신" : "권한 부여"}
              </button>

              {permActive ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => updateAdPermission(false)}
                  className="h-10 shrink-0 rounded-lg border border-[#f1c4c0] bg-white px-3 text-xs font-bold text-[#b42318] disabled:opacity-50"
                >
                  해제
                </button>
              ) : null}
            </div>
          </div>
      ) : null}
    </article>
  );
}

function MemberStatePill({ member }: { member: ProfileWithRegions }) {
  const view = memberStateView(member);
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${view.className}`}>
      {view.label}
    </span>
  );
}

function BusinessVerifyPill({ member }: { member: ProfileWithRegions }) {
  const view = businessVerifyView(member);
  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${view.className}`}>
      {view.label}
    </span>
  );
}

function normalizeConfirmPhrase(value: string) {
  return value.replace(/[\u200B-\u200D\uFEFF]/g, "").trim().normalize("NFC");
}

function WithdrawConfirmModal({
  member,
  mode,
  pending,
  error,
  onClose,
  onConfirm,
}: {
  member: ProfileWithRegions;
  mode: "normal" | "permanent";
  pending: boolean;
  error: string;
  onClose: () => void;
  onConfirm: (confirmText: string, reason: string) => void;
}) {
  const confirmRef = useRef<HTMLInputElement>(null);
  const [confirmText, setConfirmText] = useState("");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");
  const expected = mode === "permanent" ? ADMIN_MEMBER_PERMANENT_WITHDRAW_CONFIRM : ADMIN_MEMBER_NORMAL_WITHDRAW_CONFIRM;
  const expectedPhrase = expected.normalize("NFC");
  const phraseMatches = normalizeConfirmPhrase(confirmText) === expectedPhrase;
  const businessDigits = normalizeBusinessNumber(member.business_number ?? "");
  const legacyNormal =
    mode === "normal" &&
    (member.status === "rejected" || businessDigits.length !== 10 || !member.business_verify_status);

  function syncConfirm(value: string) {
    setConfirmText(value);
    if (normalizeConfirmPhrase(value) === expectedPhrase) setFormError("");
  }

  return (
    <ModalPortal>
      <div className="pointer-events-auto fixed inset-0 z-[120] flex items-end justify-center px-4 py-6 sm:items-center">
        <div
          aria-hidden="true"
          onClick={onClose}
          className="pointer-events-auto fixed inset-0 bg-[#092044]/60"
        />
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-withdraw-title"
          className="pointer-events-auto relative z-10 max-h-[86dvh] w-full max-w-md overflow-y-auto overscroll-contain touch-pan-y touch-action-pan-y rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-2xl"
          onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const typed = normalizeConfirmPhrase(confirmRef.current?.value ?? "");
          setConfirmText(confirmRef.current?.value ?? "");
          if (typed !== expectedPhrase) {
            setFormError(
              `확인 문구가 일치하지 않아 버튼이 처리되지 않습니다. '${expected}'를 그대로 입력해 주세요. 탈퇴 사유는 선택이며, 사유만 입력해서는 실행되지 않습니다.`,
            );
            return;
          }
          setFormError("");
          onConfirm(typed, reason);
        }}
      >
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          {mode === "permanent" ? "영구탈퇴" : "일반탈퇴"}
        </p>
        <h3 id="admin-withdraw-title" className="mt-2 text-base font-extrabold text-[#092044]">
          {member.company_name} 회원을 {mode === "permanent" ? "영구탈퇴" : "일반탈퇴"}할까요?
        </h3>
        <p className="mt-2 text-sm leading-6 text-[#3d4f63]">
          {mode === "permanent"
            ? `사업자번호 ${formatBusinessNumber(businessDigits) || "없음"}를 영구 가입 차단 목록에 등록합니다. 이후 같은 번호로는 다시 가입할 수 없습니다.`
            : "이메일·휴대전화·사업자번호를 해제합니다. 이후 같은 이메일, 휴대전화, 사업자번호로 다시 가입 신청할 수 있습니다."}
        </p>
        {legacyNormal ? (
          <p className="mt-2 text-sm leading-6 text-[#3d4f63]">
            가입 거절 회원, 사업자번호가 없는 회원, 국세청 확인 기록이 없는 기존 가입 회원도 일반탈퇴할 수 있습니다. 재가입은 막지 않습니다.
          </p>
        ) : null}
        <label className="mt-4 block text-xs font-bold text-[#092044]">
          확인 문구 (필수)
          <input
            ref={confirmRef}
            value={confirmText}
            onChange={(event) => syncConfirm(event.target.value)}
            onCompositionEnd={(event) => syncConfirm(event.currentTarget.value)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={expected}
            aria-describedby="admin-withdraw-phrase-help"
            className={`${inputClass} mt-1.5`}
          />
        </label>
        <p id="admin-withdraw-phrase-help" className="mt-1.5 text-xs leading-5 text-[#5c6d7e]">
          {phraseMatches
            ? "확인 문구가 일치했습니다. 아래 버튼이 활성화되었습니다."
            : `'${expected}'를 그대로 입력하면 실행 버튼이 바로 활성화됩니다.`}
        </p>
        <label className="mt-3 block text-xs font-bold text-[#5c6d7e]">
          탈퇴 사유 (선택)
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            autoComplete="off"
            placeholder="비워 두어도 탈퇴할 수 있습니다"
            className={`${inputClass} mt-1.5`}
          />
        </label>
        <p className="mt-1.5 text-xs leading-5 text-[#5c6d7e]">
          사유는 선택입니다. 사유를 입력해도 확인 문구가 맞기 전에는 실행되지 않고, 사유를 비워도 확인 문구가 맞으면 바로 처리됩니다.
        </p>
        {formError ? <p className="mt-3 text-sm font-semibold text-[#b42318]">{formError}</p> : null}
        {error ? <p className="mt-3 text-sm font-semibold text-[#b42318]">{error}</p> : null}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="h-11 rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={pending}
            aria-disabled={pending || !phraseMatches}
            className={`h-11 rounded-xl text-sm font-bold text-white disabled:opacity-50 ${
              phraseMatches
                ? mode === "permanent"
                  ? "bg-[#b42318]"
                  : "bg-[#092044]"
                : "bg-[#94a3b8]"
            }`}
          >
            {pending ? "처리 중..." : expected}
          </button>
        </div>
        </form>
      </div>
    </ModalPortal>
  );
}

function BannerEditor({
  banner,
  slot,
  label,
}: {
  banner: Banner | null;
  slot: "top" | "bottom";
  label: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(banner?.title ?? "");
  const [body, setBody] = useState(banner?.body ?? "");
  const [imageUrl, setImageUrl] = useState(banner?.image_url ?? "");
  const [linkUrl, setLinkUrl] = useState(banner?.link_url ?? "");
  const [active, setActive] = useState(banner?.active ?? false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const preview: Banner = {
    id: banner?.id ?? slot,
    slot,
    title,
    body,
    image_url: imageUrl || null,
    link_url: linkUrl || null,
    active: true,
    updated_at: banner?.updated_at ?? "",
  };

  return (
    <form
      className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage("");
        startTransition(async () => {
          const result = await saveBanner({ slot, title, body, imageUrl, linkUrl, active });
          setMessage(result.ok ? "저장했습니다." : result.message);
          if (result.ok) router.refresh();
        });
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-extrabold text-[#092044]">{label}</h3>
        <label className="flex items-center gap-2 text-sm font-semibold text-[#092044]">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            className="h-4.5 w-4.5 accent-[#092044]"
          />
          노출
        </label>
      </div>
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="제목" className={inputClass} />
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="문구"
        rows={3}
        className="w-full rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base text-[#122033] outline-none focus:border-[#092044]"
      />
      <input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="이미지 URL (선택)" className={inputClass} />
      <input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="링크 URL (선택)" className={inputClass} />
      {(title || body || imageUrl) && active ? <BannerSlot banner={preview} /> : null}
      {message ? <p className="text-sm text-[#5c6d7e]">{message}</p> : null}
      <button type="submit" disabled={pending} className="h-11 w-full rounded-xl bg-[#092044] text-sm font-bold text-white disabled:opacity-50">
        {pending ? "저장 중..." : "배너 저장"}
      </button>
    </form>
  );
}
