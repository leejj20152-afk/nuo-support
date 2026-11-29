import Link from "next/link";
import { AdHeroCarousel } from "@/components/ad-carousel";
import { HomeEmptyBodySlots } from "@/components/home-sections";
import { SetupGuide } from "@/components/setup-guide";
import { getHomeAdSlides, getMyAdPermission } from "@/lib/ads";
import { displayLabel } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export default async function HomePage() {
  const [session, adResult] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    getHomeAdSlides(),
  ]);

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  let canManageAds = Boolean(session.profile?.is_admin);
  if (!canManageAds && session.user) {
    const myPerm = await getMyAdPermission(session.user.id);
    canManageAds = myPerm.active;
  }

  const memberName = session.profile
    ? displayLabel(session.profile.member_type, session.profile.company_name, session.profile.contact_name)
    : null;

  return (
    <div className="min-h-full bg-[#f7f9fb] text-[#122033]">
      {/* 화이트 상단 헤더 바 (짙은 네이비 & 골드 #c89516 포인트) */}
      <header className="border-b border-[#e5ebf1] bg-white px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="border-b-2 border-[#c89516] pb-0.5 text-[17px] font-extrabold leading-none tracking-tight text-[#092044]">
                누오서포트
              </h1>
              <span className="truncate text-xs font-medium text-[#5c6d7e]">
                전국 POS 현장출동 네트워크
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canManageAds ? (
              <Link
                href="/ads/manage"
                prefetch
                className="rounded-lg border border-[#c89516]/45 bg-[#fdf9f0] px-2.5 py-1.5 text-xs font-bold text-[#092044] active:bg-[#f8efe0]"
              >
                광고 관리
              </Link>
            ) : null}
            {!session.user ? (
              <>
                <Link
                  href="/login"
                  prefetch
                  className="rounded-lg border border-[#d7e1e8] bg-white px-2.5 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
                >
                  로그인
                </Link>
                <Link
                  href="/signup"
                  prefetch
                  className="rounded-lg bg-[#092044] px-2.5 py-1.5 text-xs font-bold text-white active:bg-[#123163]"
                >
                  회원가입
                </Link>
              </>
            ) : (
              <Link
                href="/me"
                prefetch
                className="max-w-[7.5rem] truncate rounded-lg border border-[#d7e1e8] bg-[#f8fafc] px-2.5 py-1.5 text-xs font-semibold text-[#092044] active:bg-slate-100"
              >
                {memberName ?? "내 정보"}
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="space-y-3.5 px-4 py-4">
        {/* 1. 최상단 슬라이드 광고 배너 (최대 4페이지, 약 2초 자동 전환) */}
        <AdHeroCarousel slides={adResult.slides} canManageAds={canManageAds} />

        {/* 2. 하단 본문 빈 영역 (추후 콘텐츠 채움용 화이트 빈 컨테이너) */}
        <HomeEmptyBodySlots />
      </div>
    </div>
  );
}
