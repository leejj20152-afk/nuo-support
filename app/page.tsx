import Link from "next/link";
import { AdHeroCarousel } from "@/components/ad-carousel";
import { GuestConsentActions } from "@/components/guest-consent-actions";
import { HomeHeroBanner } from "@/components/home-hero";
import { HomeEmptyBodySlots } from "@/components/home-sections";
import { SetupGuide } from "@/components/setup-guide";
import { getHomeAdSlides, getMyAdPermission } from "@/lib/ads";
import { displayLabel } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

const GUEST_NOTICES = [
  "누오서포트는 기업명이 아닌 POS 대표님들의 운영 보조를 위한 단순 현장출동 의뢰 커뮤니티 입니다.",
  "대표님의 사업자정보와 활동 지역을 등록 후 가입확인서를 제출하면 관리자가 검토 후 승인을 합니다.",
  "작업 의뢰를 등록하면 앱 목록에 등록되고 활동 지역의 회원들에게 알림이 전송됩니다. (특정 업체 직접 선정도 가능합니다.)",
  "의뢰자가 작업희망자를 선택하면 최종 매칭이 됩니다.",
  "비용 지불은 상호간에 협의 결정 후 직접 거래하시면 되며, 금전, 작업완성도에 따른 분쟁은 앱 관리자가 책임지지 않습니다.",
  "차후 대표님들의 요구에 따라 앱이 업데이트 될 예정이며, 그 과정에서 일부 기능은 소정의 유료로 전환 될 수 있습니다.",
  "업체간 금융거래사고 방지를 위해 사업자정보 및 개인정보 수집에 동의합니다.",
] as const;

export default async function HomePage() {
  const session = await getSessionContext({ includeRegions: false });

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  // 비로그인 첫 진입 화면: 화이트 상단 배너(우측 NUO 캐릭터 로고 + 좌측 기울기 제목) + 1~7번 필독 사항 & 동의 체크박스
  if (!session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] text-[#122033]">
        <HomeHeroBanner />
        <div className="px-4 py-4">
          <GuestCard />
        </div>
      </div>
    );
  }

  // 로그인 후 홈 화면: 상단 슬라이드 광고 배너(최대 4페이지, 약 2초 자동 전환) + 아래 화이트 빈 본문 칸
  const [adResult, myPerm] = await Promise.all([
    getHomeAdSlides(),
    session.profile?.is_admin
      ? Promise.resolve({ active: true, permission: null })
      : getMyAdPermission(session.user.id),
  ]);

  const canManageAds = Boolean(session.profile?.is_admin) || myPerm.active;
  const memberName = session.profile
    ? displayLabel(session.profile.member_type, session.profile.company_name, session.profile.contact_name)
    : null;

  return (
    <div className="min-h-full bg-[#f8fafc] text-[#122033]">
      <header className="border-b border-[#e5ebf1] bg-white px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="origin-bottom-left -skew-x-12 border-b-2 border-[#c89516] pb-0.5 text-[17px] font-extrabold leading-none tracking-tight text-[#092044]">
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
            <Link
              href="/me"
              prefetch
              className="max-w-[7.5rem] truncate rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-1.5 text-xs font-semibold text-[#092044] active:bg-slate-100"
            >
              {memberName ?? "내 정보"}
            </Link>
          </div>
        </div>
      </header>

      <div className="space-y-3.5 px-4 py-4">
        <AdHeroCarousel slides={adResult.slides} canManageAds={canManageAds} />
        <HomeEmptyBodySlots />
      </div>
    </div>
  );
}

function GuestCard() {
  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)] sm:p-5">
      <h2 className="text-center text-sm font-extrabold leading-snug tracking-tight text-[#092044] sm:text-[15px]">
        <span aria-hidden="true">■ </span>
        가입 전 필독 사항 안내
        <span aria-hidden="true"> ■</span>
      </h2>
      <ol className="mt-4 space-y-3 text-sm leading-6 text-[#122033]">
        {GUEST_NOTICES.map((notice, index) => (
          <li key={notice} className="flex gap-1.5 break-keep">
            <span className="shrink-0 font-bold text-[#092044]">{index + 1}.</span>
            <span className="min-w-0">{notice}</span>
          </li>
        ))}
      </ol>
      <GuestConsentActions />
    </section>
  );
}
