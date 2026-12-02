"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewMember, saveBanner } from "@/app/actions/admin";
import { grantMemberAdPermission } from "@/app/actions/ads";
import { BannerSlot } from "@/components/banner-slot";
import { Notice, StatusPill, inputClass } from "@/components/ui";
import { AD_DURATION_MONTHS_LIST, MAX_HOME_AD_SLIDES } from "@/lib/ads-constants";
import {
  formatBusinessNumber,
  formatDateDot,
  formatLandlineOrPhone,
  formatPhone,
  formatWon,
  shortSido,
} from "@/lib/format";
import { activityPurposeLabel } from "@/lib/points-constants";
import type {
  AdDurationMonths,
  AdPermission,
  Banner,
  MemberStatus,
  ProfileWithRegions,
} from "@/lib/types";

export function AdminPanel({
  members,
  banners,
  adPermissions,
  activeSlideCount,
  adsSchemaMissing,
  nowMs,
}: {
  members: ProfileWithRegions[];
  banners: Banner[];
  adPermissions: Record<string, AdPermission>;
  activeSlideCount: number;
  adsSchemaMissing: boolean;
  nowMs: number;
}) {
  const [filter, setFilter] = useState<MemberStatus | "all">("pending");
  const visible = members.filter((member) => (filter === "all" ? true : member.status === filter));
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
            현재 활성 슬라이드 {activeSlideCount} / 최대 {MAX_HOME_AD_SLIDES}페이지 · 약 2초 자동 전환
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

      <div
        id="member-approvals"
        className="scroll-mt-4 grid grid-cols-4 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1 text-xs font-bold shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
      >
        {(
          [
            ["pending", "대기"],
            ["approved", "승인"],
            ["rejected", "거절"],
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
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? <Notice>표시할 회원이 없습니다.</Notice> : null}

      {visible.map((member) => (
        <MemberCard
          key={member.id}
          member={member}
          adPermission={adPermissions[member.id] ?? null}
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
  nowMs,
}: {
  member: ProfileWithRegions;
  adPermission: AdPermission | null;
  nowMs: number;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [permMessage, setPermMessage] = useState("");
  const [months, setMonths] = useState<AdDurationMonths>(adPermission?.duration_months ?? 1);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const regions = member.profile_regions ?? [];
  const hasIdPhoto = Boolean(member.id_photo_path);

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
            <p className="text-xs font-semibold text-[#5c6d7e]">
              {member.member_type === "freelancer" ? "개인 프리랜서" : "업체 관계자"}
            </p>
            <h3 className="mt-1 text-lg font-extrabold text-[#092044]">{member.company_name}</h3>
            <p className="text-sm text-[#5c6d7e]">{member.contact_name}</p>
          </div>
        </div>
        <StatusPill status={member.status} />
      </div>

      {photoOpen && hasIdPhoto ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="증명사진 상세 확인"
          onClick={() => setPhotoOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#092044]/75 px-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-xs overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-2xl"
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
              <StatusPill status={member.status} />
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
        <div className="flex justify-between gap-3">
          <dt className="text-[#5c6d7e]">보유 포인트</dt>
          <dd className="text-right font-bold tabular-nums text-[#092044]">{formatWon(member.points)}P</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-[#5c6d7e]">
        {regions.length === 0
          ? "활동 지역 없음"
          : regions.map((region) => `${shortSido(region.sido)} ${region.sigungu}`).join(" · ")}
      </p>
      {error ? <p className="mt-2 text-sm text-[#b42318]">{error}</p> : null}
      {permMessage ? <p className="mt-2 text-xs font-semibold text-[#0f6b63]">{permMessage}</p> : null}

      {!member.is_admin ? (
        <>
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

          {/* 일반회원 광고 배너 등록/편집 권한 부여 (1~6개월) */}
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
        </>
      ) : null}
    </article>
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
