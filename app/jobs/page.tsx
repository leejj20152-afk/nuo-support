import Link from "next/link";
import { ApprovalGate } from "@/components/approval-gate";
import { JobsListClient } from "@/components/jobs-list-client";
import type { JobCardMode } from "@/components/job-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { listMyRequestedJobs, listMyWorkedJobs, listRegionJobs } from "@/lib/data";
import { getLocalSessionUserId, getSessionContext } from "@/lib/session";

export const metadata = { title: "의뢰" };

type JobsTab = "region" | "requested" | "worked";

function resolveTab(raw?: string): JobsTab {
  if (raw === "requested" || raw === "mine") return "requested";
  if (raw === "worked") return "worked";
  return "region";
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ tab: rawTab }, localUserId] = await Promise.all([
    searchParams,
    getLocalSessionUserId(),
  ]);
  const activeTab = resolveTab(rawTab);
  const isMyActivityTab = activeTab === "requested" || activeTab === "worked";

  const [session, jobsResult] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    localUserId
      ? activeTab === "requested"
        ? listMyRequestedJobs(localUserId, 400)
        : activeTab === "worked"
          ? listMyWorkedJobs(localUserId, 400)
          : listRegionJobs(localUserId, 400)
      : Promise.resolve({ jobs: [], error: null }),
  ]);

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  const approved =
    session.profile?.status === "approved" || Boolean(session.profile?.is_admin);
  const canViewList = Boolean(session.user) && (isMyActivityTab || approved);
  const jobs = canViewList ? jobsResult.jobs : [];
  const error = canViewList ? jobsResult.error : null;

  const cardMode: JobCardMode =
    activeTab === "requested"
      ? "requested"
      : activeTab === "worked"
        ? "worked"
        : "browse";

  const headerDescription =
    activeTab === "requested"
      ? "본인이 등록한 의뢰 목록입니다. 요청중 상태 의뢰는 취소하여 앱에서 완전히 삭제할 수 있습니다."
      : activeTab === "worked"
        ? "본인이 작업희망 신청했거나 매칭되어 진행·완료한 작업 목록입니다."
        : "같은 활동 지역의 승인 회원이 등록한 의뢰를 확인하고 작업희망을 신청합니다.";

  return (
    <div className="min-h-full bg-[#f8fafc] pb-6">
      <PageHeader title="의뢰 · 내 활동" description={headerDescription} />
      <div className="px-4 pt-4">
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
      <div className="mt-3.5 space-y-3 px-4">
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
