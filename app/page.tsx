import Link from "next/link";
import { BannerSlot } from "@/components/banner-slot";
import { JobCard } from "@/components/job-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, StatusPill } from "@/components/ui";
import { displayLabel, shortSido } from "@/lib/format";
import { getBanners, listMyJobs, listRegionJobs } from "@/lib/data";
import { getSessionContext } from "@/lib/session";

export default async function HomePage() {
  const session = await getSessionContext();
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  const banners = await getBanners();
  const top = banners.find((banner) => banner.slot === "top") ?? null;
  const bottom = banners.find((banner) => banner.slot === "bottom") ?? null;
  const approved = session.profile?.status === "approved";
  const regionJobs = approved ? (await listRegionJobs()).jobs.slice(0, 3) : [];
  const myJobs = session.user ? (await listMyJobs(session.user.id)).jobs.slice(0, 2) : [];

  return (
    <div>
      <section className="bg-navy px-5 pb-8 pt-7 text-white">
        <p className="text-[11px] font-bold tracking-[0.18em] text-white/65">NUO SUPPORT</p>
        <h1 className="mt-2 text-[2rem] font-extrabold leading-tight">누오서포트</h1>
        <p className="mt-2 max-w-[18rem] text-sm leading-6 text-white/80">
          전국 POS · 키오스크 · 네트워크 현장 출동을 선착순 한 명에게 연결합니다.
        </p>
      </section>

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
          <Link href="/jobs/new" className="flex h-14 items-center justify-center rounded-2xl bg-navy text-[17px] font-bold text-white">
            의뢰 등록하기
          </Link>
        ) : null}

        {approved && regionJobs.length > 0 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">내 지역 의뢰</h2>
              <Link href="/jobs" className="text-sm font-semibold text-navy">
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
              <Link href="/jobs?tab=mine" className="text-sm font-semibold text-navy">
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

function GuestCard() {
  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      <ol className="space-y-3 text-sm leading-6">
        <li>1. 활동 지역을 등록하고 승인을 받습니다.</li>
        <li>2. 현장 의뢰를 올리면 그 지역 회원에게 알림이 갑니다.</li>
        <li>3. 먼저 수락한 1명과 연락처가 연결됩니다.</li>
      </ol>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Link href="/signup" className="flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white">
          회원가입
        </Link>
        <Link href="/login" className="flex h-12 items-center justify-center rounded-2xl border border-line bg-white text-sm font-bold text-navy">
          로그인
        </Link>
      </div>
    </section>
  );
}
