import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AcceptPanel } from "@/app/jobs/[id]/accept-panel";
import { LifecyclePanel } from "@/app/jobs/[id]/lifecycle-panel";
import { ApprovalGate } from "@/components/approval-gate";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader, StatusPill } from "@/components/ui";
import { alreadyAcceptedMessage, formatPhone, formatVisit, formatWon, shortSido } from "@/lib/format";
import { getJobDetail } from "@/lib/data";
import { getSessionContext } from "@/lib/session";
import type { NotifyMode } from "@/lib/notifications";
import type { JobDetail, MemberStatus } from "@/lib/types";

export const metadata = { title: "현장 의뢰" };

const notices: Record<NotifyMode, (count: number) => string> = {
  sent: (count) => `의뢰를 등록했습니다. ${count}명에게 알림톡을 보냈습니다.`,
  dry_run: (count) => `의뢰를 등록했습니다. 알림 ${count}건은 서버 콘솔에 dry-run으로 출력했습니다.`,
  empty: () => "의뢰를 등록했습니다. 이 지역에 승인된 활동 회원이 없습니다.",
  skipped: () => "의뢰를 등록했습니다. 서비스 롤 키가 없어 알림 대상을 조회하지 못했습니다.",
  failed: () => "의뢰는 등록됐지만 알림톡 발송에 실패했습니다. 서버 로그를 확인해 주세요.",
};

export default async function JobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; count?: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [session, result, query] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    getJobDetail(id),
    searchParams,
  ]);
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.user) redirect(`/login?next=/jobs/${id}`);

  if (!result.ok && result.code === "not_found") notFound();

  const noticeMode = query.notice as NotifyMode | undefined;
  const noticeCount = Number(query.count ?? 0);

  return (
    <div className="pb-6">
      <PageHeader title="현장 의뢰" description="수락은 선착순 1명입니다. 연락처는 매칭된 뒤에만 공개됩니다." />
      {!result.ok ? (
        <div className="mt-4 px-5">
          {result.code === "not_approved" ? (
            <ApprovalGate status={session.profile?.status ?? "pending"} />
          ) : (
            <Notice tone="danger">{result.message}</Notice>
          )}
        </div>
      ) : (
        <JobBody
          job={result.job}
          approved={session.profile?.status === "approved"}
          status={session.profile?.status ?? null}
          notice={
            result.job.isRequester && noticeMode && noticeMode in notices
              ? notices[noticeMode](Number.isFinite(noticeCount) ? noticeCount : 0)
              : null
          }
        />
      )}
      <p className="mt-6 px-5 text-center">
        <Link href="/jobs" prefetch className="text-sm font-semibold text-navy">
          의뢰 목록
        </Link>
      </p>
    </div>
  );
}

function JobBody({
  job,
  approved,
  status,
  notice,
}: {
  job: JobDetail;
  approved: boolean;
  status: MemberStatus | null;
  notice: string | null;
}) {
  const displayStatus = job.completedAt ? "completed" : job.status;
  const canAccept = approved && job.status === "open" && !job.completedAt && !job.isRequester;
  const canFinish = job.isAccepter && job.status === "matched" && !job.completedAt;
  const lateMessage =
    displayStatus === "matched" && !job.isRequester && !job.isAccepter
      ? alreadyAcceptedMessage(job.accepterLabel || "다른 회원")
      : null;

  return (
    <div className={`mt-2 space-y-4 px-5 ${canAccept ? "pb-24" : ""}`}>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <section className="rounded-3xl border border-line bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-amber-2">{job.workType}</p>
            <h2 className="mt-1 text-2xl font-extrabold">
              {shortSido(job.sido)} {job.sigungu}
            </h2>
          </div>
          <StatusPill status={displayStatus} />
        </div>
        <p className="mt-4 text-3xl font-extrabold tracking-tight text-navy">{formatWon(job.fee)}원</p>
        <dl className="mt-5 space-y-3 text-sm">
          <Row label="방문" value={formatVisit(job.visitAt)} />
          <Row label="주소" value={`${job.sido} ${job.sigungu} ${job.addressDetail}`} />
          <Row label="작업 내용" value={job.description} />
          {job.isRequester ? <Row label="알림 대상" value={`${job.notifiedCount}명`} /> : null}
        </dl>
      </section>

      {job.status === "open" && job.lastCancelledAt && job.lastCancelReason ? (
        <Notice tone="warn">수락이 취소되어 다시 모집 중입니다. 사유: {job.lastCancelReason}</Notice>
      ) : null}
      {job.status === "open" && job.lastCancelledAt && !job.lastCancelReason ? (
        <Notice tone="warn">이전 수락이 취소되어 다시 모집 중입니다.</Notice>
      ) : null}
      {job.status === "open" && !job.isRequester ? (
        <Notice>같은 활동 지역의 승인 회원만 수락할 수 있습니다. 연락처는 수락한 뒤에 공개됩니다.</Notice>
      ) : null}
      {job.isRequester && job.status === "open" && !job.lastCancelledAt ? <Notice>수락을 기다리는 중입니다.</Notice> : null}
      {job.completedAt ? <Notice tone="ok">작업 완료가 보고되었습니다.</Notice> : null}
      {job.showContacts ? <ContactCards job={job} /> : null}
      {displayStatus === "matched" && !job.showContacts ? (
        <Notice tone="warn">{lateMessage ?? "이미 다른 회원이 수락했습니다."}</Notice>
      ) : null}
      {!canAccept && !approved && !job.isRequester ? <ApprovalGate status={status} /> : null}
      {canAccept ? <AcceptPanel jobId={job.id} initialMessage={null} /> : null}
      {lateMessage ? <AcceptPanel jobId={job.id} initialMessage={lateMessage} canAccept={false} /> : null}
      {canFinish ? <LifecyclePanel jobId={job.id} /> : null}
    </div>
  );
}

function ContactCards({
  job,
}: {
  job: {
    isRequester: boolean;
    isAccepter: boolean;
    requesterLabel: string | null;
    accepterLabel: string | null;
    requesterPhone: string | null;
    accepterPhone: string | null;
    requesterName: string | null;
    accepterName: string | null;
    requesterCompany: string | null;
    accepterCompany: string | null;
  };
}) {
  return (
    <div className="space-y-3">
      <ContactCard
        role="의뢰자"
        label={job.requesterLabel}
        name={job.requesterName}
        company={job.requesterCompany}
        phone={job.requesterPhone}
      />
      <ContactCard
        role="수락자"
        label={job.accepterLabel}
        name={job.accepterName}
        company={job.accepterCompany}
        phone={job.accepterPhone}
      />
    </div>
  );
}

function ContactCard({
  role,
  label,
  name,
  company,
  phone,
}: {
  role: string;
  label: string | null;
  name: string | null;
  company: string | null;
  phone: string | null;
}) {
  if (!phone) return null;
  return (
    <section className="rounded-3xl bg-navy px-5 py-4 text-white">
      <p className="text-xs font-bold text-white/70">{role}</p>
      <h3 className="mt-1 text-lg font-extrabold">{label}</h3>
      <p className="mt-1 text-sm text-white/80">
        {company === "프리랜서" ? "프리랜서" : company} · {name}
      </p>
      <a href={`tel:${phone}`} className="mt-4 flex h-12 items-center justify-center rounded-2xl bg-white text-base font-extrabold text-navy">
        {formatPhone(phone)}
      </a>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-mute">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap leading-6 text-ink">{value}</dd>
    </div>
  );
}
