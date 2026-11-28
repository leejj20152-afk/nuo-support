import Link from "next/link";
import { ApprovalGate } from "@/components/approval-gate";
import { JobCard } from "@/components/job-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { listMyJobs, listRegionJobs } from "@/lib/data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "의뢰" };

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getSessionContext();
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  const { tab } = await searchParams;
  const mine = tab === "mine";
  const approved = session.profile?.status === "approved";
  const region = approved && !mine ? await listRegionJobs() : { jobs: [], error: null };
  const own = session.user && mine ? await listMyJobs(session.user.id) : { jobs: [], error: null };
  const jobs = mine ? own.jobs : region.jobs;
  const error = mine ? own.error : region.error;

  return (
    <div className="pb-6">
      <PageHeader title="의뢰" description="같은 활동 지역의 승인 회원이 올린 의뢰를 함께 보고 수락합니다." />
      <div className="mt-4 grid grid-cols-2 gap-2 px-5">
        <Tab href="/jobs" active={!mine} label="내 지역" />
        <Tab href="/jobs?tab=mine" active={mine} label="내 의뢰" />
      </div>
      <div className="mt-4 space-y-3 px-5">
        {!session.user ? <ApprovalGate status={null} /> : null}
        {session.user && !approved && !mine ? <ApprovalGate status={session.profile?.status ?? "pending"} /> : null}
        {error ? <Notice tone="danger">목록을 불러오지 못했습니다.</Notice> : null}
        {session.user && (approved || mine) && jobs.length === 0 ? (
          <Notice>{mine ? "등록하거나 수락한 의뢰가 없습니다." : "내 활동 지역에 열린 의뢰가 없습니다."}</Notice>
        ) : null}
        {jobs.map((job) => (
          <JobCard key={job.id} job={job} />
        ))}
      </div>
    </div>
  );
}

function Tab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`flex h-11 items-center justify-center rounded-xl text-sm font-bold ${
        active ? "bg-navy text-white" : "bg-white text-mute"
      }`}
    >
      {label}
    </Link>
  );
}
