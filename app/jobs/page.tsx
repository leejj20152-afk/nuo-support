import Link from "next/link";
import { AdHeroCarousel } from "@/components/ad-carousel";
import { ApprovalGate } from "@/components/approval-gate";
import { JobCreateTrigger } from "@/components/job-create-modal";
import { JobsListClient } from "@/components/jobs-list-client";
import type { JobCardMode } from "@/components/job-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice } from "@/components/ui";
import { listMyRequestedJobs, listMyWorkedJobs, listRegionJobs } from "@/lib/data";
import { getJobsAdSlides, getMyAdPermission } from "@/lib/ads";
import { triggerOpportunisticPushReminders } from "@/lib/notifications";
import { isRequestSubmissionLocked } from "@/lib/service-settings";
import { getLocalSessionUserId, getSessionContext } from "@/lib/session";

export const metadata = { title: "내 의뢰" };

type JobsTab = "region" | "requested" | "worked";

function resolveTab(raw?: string): JobsTab {
  if (raw === "requested" || raw === "mine") return "requested";
  if (raw === "worked") return "worked";
  return "region";
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; compose?: string }>;
}) {
  const [{ tab: rawTab, compose }, localUserId] = await Promise.all([
    searchParams,
    getLocalSessionUserId(),
  ]);
  const activeTab = resolveTab(rawTab);
  const isMyActivityTab = activeTab === "requested" || activeTab === "worked";

  const [session, jobsResult, jobsAds, submissionLocked] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    localUserId
      ? activeTab === "requested"
        ? listMyRequestedJobs(localUserId, 400)
        : activeTab === "worked"
          ? listMyWorkedJobs(localUserId, 400)
          : listRegionJobs(localUserId, 400)
      : Promise.resolve({ jobs: [], error: null }),
    getJobsAdSlides(),
    isRequestSubmissionLocked(),
  ]);

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (session.user) triggerOpportunisticPushReminders();

  const approved =
    (session.profile?.status === "approved" || Boolean(session.profile?.is_admin)) &&
    !session.profile?.suspended_at;
  const myPerm =
    session.user && !session.profile?.is_admin ? await getMyAdPermission(session.user.id) : null;
  const canManageAds = Boolean(session.profile?.is_admin) || Boolean(myPerm?.active);
  const canViewList = Boolean(session.user) && (isMyActivityTab || approved);
  const jobs = canViewList ? jobsResult.jobs : [];
  const error = canViewList ? jobsResult.error : null;

  const cardMode: JobCardMode =
    activeTab === "requested"
      ? "requested"
      : activeTab === "worked"
        ? "worked"
        : "browse";

  const showJobsBanner = jobsAds.slides.length > 0 || canManageAds;

  const headerDescription =
    activeTab === "requested"
      ? "본인이 등록한 의뢰 목록 · 요청중 취소 가능"
      : activeTab === "worked"
        ? "작업희망 지원 및 매칭·진행·완료 작업 내역"
        : "활동 지역 의뢰 확인·지원 및 새 현장 의뢰등록";

  return (
    <div className="min-h-full bg-[#f8fafc] pb-28">
      {/* 상단 1줄 컴팩트 헤더 (타이틀 + 한 줄 설명 인라인 배치) */}
      <header className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h1 className="shrink-0 border-l-2 border-[#c89516] pl-2 text-[17px] font-extrabold leading-none tracking-tight whitespace-nowrap text-[#092044] sm:text-lg">
            내 의뢰
          </h1>
          <p className="min-w-0 truncate whitespace-nowrap text-[11.5px] font-medium leading-none tracking-tight text-[#5c6d7e] sm:text-xs">
            {headerDescription}
          </p>
        </div>
      </header>

      {showJobsBanner ? (
        <div className="my-3">
          <AdHeroCarousel
            slides={jobsAds.slides}
            canManageAds={canManageAds}
            label="내 의뢰 광고 배너"
            emptyTitle="내 의뢰 상단 광고가 없습니다."
            manageHref="/ads/manage?placement=jobs"
            snug
            bleed
          />
        </div>
      ) : null}

      <div className={showJobsBanner ? "px-4" : "px-4 pt-3"}>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          <Tab href="/jobs" active={activeTab === "region"} label="내 지역 의뢰" />
          <Tab
            href="/jobs?tab=requested"
            active={activeTab === "requested"}
            label="내가 의뢰한 건"
          />
          <Tab
            href="/jobs?tab=worked"
            active={activeTab === "worked"}
            label="내가 작업한 건"
          />
        </div>
      </div>

      <div className="mt-3 space-y-3 px-4">
        {!session.user ? <ApprovalGate status={null} /> : null}
        {session.user && !approved && !isMyActivityTab ? (
          <ApprovalGate status={session.profile?.status ?? "pending"} />
        ) : null}
        {error ? <Notice tone="danger">목록을 불러오지 못했습니다.</Notice> : null}
        {session.user && (approved || isMyActivityTab) && !error ? (
          <JobsListClient
            key={activeTab}
            jobs={jobs}
            mode={cardMode}
            currentUserId={session.user.id}
          />
        ) : null}
      </div>

      {/* 하단 5탭 바 위 우하단 고정 '+ 의뢰등록' 액션 버튼 (transform 미사용으로 내부 모달 전체화면 유지) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.65rem+env(safe-area-inset-bottom))] mx-auto flex w-full max-w-md justify-end px-4">
        <JobCreateTrigger
          isLoggedIn={Boolean(session.user)}
          approved={approved}
          isAdmin={Boolean(session.profile?.is_admin)}
          submissionLocked={submissionLocked}
          memberStatus={session.profile?.status ?? null}
          initialOpen={compose === "1"}
          floating
        />
      </div>
    </div>
  );
}

function Tab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      prefetch
      className={`flex h-10 items-center justify-center rounded-lg px-1 text-center text-xs font-bold tracking-tight transition-colors sm:text-[13px] ${
        active
          ? "bg-[#092044] text-white"
          : "bg-transparent text-[#5c6d7e] hover:text-[#092044]"
      }`}
    >
      {label}
    </Link>
  );
}
