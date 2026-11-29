import Link from "next/link";
import { BannerSlot } from "@/components/banner-slot";
import { HomeHeroBanner } from "@/components/home-hero";
import { JobCard } from "@/components/job-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, StatusPill } from "@/components/ui";
import { displayLabel, shortSido } from "@/lib/format";
import { getActiveBanners, listMyJobs, listRegionJobs } from "@/lib/data";
import { getSessionContext } from "@/lib/session";

export default async function HomePage() {
  const [session, banners] = await Promise.all([
    getSessionContext({ includeRegions: true }),
    getActiveBanners(),
  ]);
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  const top = banners.find((banner) => banner.slot === "top") ?? null;
  const bottom = banners.find((banner) => banner.slot === "bottom") ?? null;
  const approved = session.profile?.status === "approved";

  const [regionResult, myResult] = session.user
    ? await Promise.all([
        approved ? listRegionJobs(3) : Promise.resolve({ jobs: [], error: null }),
        listMyJobs(session.user.id, 2),
      ])
    : [
        { jobs: [], error: null },
        { jobs: [], error: null },
      ];
  const regionJobs = regionResult.jobs;
  const myJobs = myResult.jobs;

  return (
    <div>
      <HomeHeroBanner />

      <div className="space-y-4 px-5 py-5">
        <BannerSlot banner={top} />

        {!session.user ? <GuestCard /> : null}
        {session.profile ? (
          <section className="rounded-3xl border border-line bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-mute">
                  {session.profile.member_type === "freelancer" ? "프리랜서" : "업체"}
                </p>
                <h2 className="mt-1 text-lg font-extrabold">
                  {displayLabel(session.profile.member_type, session.profile.company_name, session.profile.contact_name)}
                </h2>
              </div>
              <StatusPill status={session.profile.status} />
            </div>
            {session.profile.status === "pending" ? (
              <p className="mt-3 text-sm leading-6 text-mute">승인 전에는 의뢰 등록과 수락이 잠겨 있습니다.</p>
            ) : null}
            {session.profile.status === "rejected" ? (
              <p className="mt-3 text-sm leading-6 text-danger">가입 신청이 거절되었습니다.</p>
            ) : null}
            {approved ? (
              <p className="mt-3 text-sm leading-6 text-mute">
                활동 지역 {session.regions.length}곳 · {session.regions.slice(0, 2).map((region) => `${shortSido(region.sido)} ${region.sigungu}`).join(", ")}
                {session.regions.length > 2 ? " 외" : ""}
              </p>
            ) : null}
          </section>
        ) : null}

        {approved ? (
          <Link href="/jobs/new" prefetch className="flex h-14 items-center justify-center rounded-2xl bg-navy text-[17px] font-bold text-white">
            의뢰 등록하기
          </Link>
        ) : null}

        {approved && regionJobs.length > 0 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">내 지역 의뢰</h2>
              <Link href="/jobs" prefetch className="text-sm font-semibold text-navy">
                전체
              </Link>
            </div>
            {regionJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </section>
        ) : null}

        {approved && regionJobs.length === 0 ? <Notice>내 활동 지역에 열린 의뢰가 없습니다.</Notice> : null}

        {myJobs.length > 0 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">내 의뢰</h2>
              <Link href="/jobs?tab=mine" prefetch className="text-sm font-semibold text-navy">
                전체
              </Link>
            </div>
            {myJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </section>
        ) : null}

        <BannerSlot banner={bottom} />
      </div>
    </div>
  );
}

const guestNotices = [
  "누오서포트는 기업명이 아닌 POS 대표님들의 운영 보조를 위한 단순 현장출동 의뢰 커뮤니티 입니다.",
  "대표님의 사업자정보와 활동 지역을 등록 후 가입확인서를 제출하면 관리자가 검토 후 승인을 합니다.",
  "작업 의뢰를 등록하면 앱 목록에 등록되고 활동 지역의 회원들에게 알림이 전송됩니다. (특정 업체 직접 선정도 가능합니다.)",
  "의뢰자가 작업희망자를 선택하면 최종 매칭이 됩니다.",
  "비용 지불은 상호간에 협의 결정 후 직접 거래하시면 되며, 금전, 작업완성도에 따른 분쟁은 앱 관리자가 책임지지 않습니다.",
  "차후 대표님들의 요구에 따라 앱이 업데이트 될 예정이며, 그 과정에서 일부 기능은 소정의 유료로 전환 될 수 있습니다.",
];

function GuestCard() {
  return (
    <section className="rounded-3xl border border-line bg-white p-4 sm:p-5">
      <h2 className="text-center text-sm font-extrabold leading-snug tracking-tight text-[#092044] sm:text-[15px]">
        <span aria-hidden="true">■ </span>
        가입 전 필독 사항 안내
        <span aria-hidden="true"> ■</span>
      </h2>
      <ol className="mt-4 space-y-3 text-sm leading-6 text-ink">
        {guestNotices.map((notice, index) => (
          <li key={notice} className="flex gap-1.5 break-keep">
            <span className="shrink-0 font-bold text-[#092044]">{index + 1}.</span>
            <span className="min-w-0">{notice}</span>
          </li>
        ))}
      </ol>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Link href="/signup" prefetch className="flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white">
          회원가입
        </Link>
        <Link href="/login" prefetch className="flex h-12 items-center justify-center rounded-2xl border border-line bg-white text-sm font-bold text-navy">
          로그인
        </Link>
      </div>
    </section>
  );
}
