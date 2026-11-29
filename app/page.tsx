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
    <div className="min-h-full bg-[#07111f] text-slate-100">
      {/* 상단 다크/네이비 브랜드 바 */}
      <header className="border-b border-white/[0.07] bg-[#081527]/85 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]" aria-hidden="true" />
            <h1 className="truncate text-[15px] font-extrabold tracking-tight text-white">
              누오서포트
            </h1>
            <span className="shrink-0 rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-amber-300 ring-1 ring-inset ring-amber-400/25">
              POS NETWORK
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {canManageAds ? (
              <Link
                href="/ads/manage"
                prefetch
                className="rounded-full bg-sky-400/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 ring-1 ring-inset ring-sky-400/30 active:bg-sky-400/25"
              >
                광고 관리
              </Link>
            ) : null}
            {!session.user ? (
              <>
                <Link
                  href="/login"
                  prefetch
                  className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-bold text-slate-200 ring-1 ring-inset ring-white/15 active:bg-white/10"
                >
                  로그인
                </Link>
                <Link
                  href="/signup"
                  prefetch
                  className="rounded-full bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 active:bg-sky-400"
                >
                  회원가입
                </Link>
              </>
            ) : (
              <Link
                href="/me"
                prefetch
                className="max-w-[7.5rem] truncate rounded-full bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-slate-200 ring-1 ring-inset ring-white/10 active:bg-white/10"
              >
                {memberName ?? "내 정보"}
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="space-y-4 px-4 py-4">
        {/* 1. 최상단 슬라이드 광고 배너 (최대 4페이지, 약 2초 자동 전환) */}
        <AdHeroCarousel slides={adResult.slides} canManageAds={canManageAds} />

        {/* 2. 하단 본문 빈 슬롯 영역 (추후 콘텐츠 배치용 빈 컨테이너) */}
        <HomeEmptyBodySlots />
      </div>
    </div>
  );
}
