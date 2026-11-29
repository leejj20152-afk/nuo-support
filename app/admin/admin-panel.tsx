"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reviewMember, saveBanner } from "@/app/actions/admin";
import { grantMemberAdPermission } from "@/app/actions/ads";
import { BannerSlot } from "@/components/banner-slot";
import { Notice, StatusPill, inputClass } from "@/components/ui";
import { AD_DURATION_MONTHS_LIST, MAX_HOME_AD_SLIDES } from "@/lib/ads-constants";
import { formatDateDot, formatPhone, shortSido } from "@/lib/format";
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
    <div className="space-y-5 px-5 py-4">
      {/* 최상단 슬라이드 광고 배너 관리 바로가기 카드 */}
      <section className="rounded-3xl border border-line bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">홈 슬라이드 광고</p>
            <h2 className="mt-1 text-base font-extrabold text-ink">
              홈 상단 슬라이드 광고 · 랜딩페이지
            </h2>
            <p className="mt-1 text-xs leading-5 text-mute">
              현재 활성 슬라이드 {activeSlideCount} / 최대 {MAX_HOME_AD_SLIDES}페이지 · 약 2초 자동 전환
            </p>
          </div>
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
          className="mt-3.5 flex h-12 w-full items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white"
        >
          슬라이드 광고 등록 · 전체 관리
        </Link>
      </section>

      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-white p-1 text-xs font-bold">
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
            className={`h-10 rounded-xl ${filter === value ? "bg-navy text-white" : "text-mute"}`}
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
      <section className="space-y-3">
        <h2 className="text-base font-extrabold">보조 텍스트 배너</h2>
        <p className="text-xs leading-5 text-mute">기존 상·하단 공지형 슬롯 데이터를 관리합니다.</p>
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
  const [pending, startTransition] = useTransition();
  const regions = member.profile_regions ?? [];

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
    <article className="rounded-3xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-mute">{member.member_type === "freelancer" ? "프리랜서" : "업체"}</p>
          <h3 className="mt-1 text-lg font-extrabold">{member.company_name}</h3>
          <p className="text-sm text-mute">{member.contact_name}</p>
        </div>
        <StatusPill status={member.status} />
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-mute">연락처</dt>
          <dd className="font-semibold">{formatPhone(member.phone)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-mute">소재지</dt>
          <dd className="text-right font-semibold">{member.base_location}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-mute">
        {regions.length === 0
          ? "활동 지역 없음"
          : regions.map((region) => `${shortSido(region.sido)} ${region.sigungu}`).join(" · ")}
      </p>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      {permMessage ? <p className="mt-2 text-xs font-semibold text-ok">{permMessage}</p> : null}

      {!member.is_admin ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => review("approved")}
              className="h-12 rounded-2xl bg-navy text-sm font-bold text-white disabled:opacity-50"
            >
              승인
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => review("rejected")}
              className="h-12 rounded-2xl border border-danger/30 text-sm font-bold text-danger disabled:opacity-50"
            >
              거절
            </button>
          </div>

          {/* 일반회원 광고 배너 등록/편집 권한 부여 (1~6개월) */}
          <div className="mt-3.5 rounded-2xl border border-line bg-paper/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-ink">광고 배너 권한 (1~6개월)</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  permActive
                    ? "bg-ok/10 text-ok"
                    : adPermission && permExpired && adPermission.enabled
                      ? "bg-amber/15 text-amber-2"
                      : "bg-line/70 text-mute"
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
                className="h-10 flex-1 rounded-xl border border-line bg-white px-2.5 text-sm font-semibold text-ink outline-none focus:border-navy"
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
                className="h-10 shrink-0 rounded-xl bg-navy px-3.5 text-xs font-bold text-white disabled:opacity-50"
              >
                {permActive ? "기간 갱신" : "권한 부여"}
              </button>

              {permActive ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => updateAdPermission(false)}
                  className="h-10 shrink-0 rounded-xl border border-danger/30 bg-white px-3 text-xs font-bold text-danger disabled:opacity-50"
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
      className="space-y-3 rounded-3xl border border-line bg-white p-4"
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
        <h3 className="text-sm font-extrabold">{label}</h3>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} className="h-5 w-5 accent-navy" />
          노출
        </label>
      </div>
      <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="제목" className={inputClass} />
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="문구"
        rows={3}
        className="w-full rounded-xl border border-line px-3 py-3 text-base outline-none focus:border-navy"
      />
      <input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="이미지 URL (선택)" className={inputClass} />
      <input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="링크 URL (선택)" className={inputClass} />
      {(title || body || imageUrl) && active ? <BannerSlot banner={preview} /> : null}
      {message ? <p className="text-sm text-mute">{message}</p> : null}
      <button type="submit" disabled={pending} className="h-12 w-full rounded-2xl bg-navy text-sm font-bold text-white disabled:opacity-50">
        {pending ? "저장 중..." : "배너 저장"}
      </button>
    </form>
  );
}
