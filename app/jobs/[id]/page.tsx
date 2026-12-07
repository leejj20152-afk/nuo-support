import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AcceptPanel } from "@/app/jobs/[id]/accept-panel";
import { AdminDeletePanel } from "@/app/jobs/[id]/admin-delete-panel";
import { LifecyclePanel } from "@/app/jobs/[id]/lifecycle-panel";
import { RequesterManagePanel } from "@/app/jobs/[id]/requester-manage-panel";
import { ApprovalGate } from "@/components/approval-gate";
import { JobRatingCard } from "@/components/job-rating-card";
import { SetupGuide } from "@/components/setup-guide";
import { WorkerRatingBadge } from "@/components/star-rating";
import { Notice, PageHeader, StatusPill } from "@/components/ui";
import { alreadyAcceptedMessage, formatPhone, formatVisit, formatWon, shortSido } from "@/lib/format";
import { getJobDetail, hasViewerApplied, listJobApplicants } from "@/lib/data";
import { getSessionContext } from "@/lib/session";
import type { NotifyMode } from "@/lib/notifications";
import type { IdPhotoKind, JobApplicant, JobDetail, MemberStatus, WorkerRatingStats } from "@/lib/types";

export const metadata = { title: "현장 의뢰" };

const notices: Record<NotifyMode, (count: number, charged: number) => string> = {
  sent: (count, charged) =>
    charged > 0
      ? `의뢰를 등록했습니다. ${count}명에게 알림톡을 보냈습니다. (${formatWon(charged)}P 차감)`
      : `의뢰를 등록했습니다. ${count}명에게 알림톡을 보냈습니다.`,
  app_only: () => "의뢰를 등록했습니다. 알림톡 미발송으로 앱 의뢰 목록에만 등록되었습니다. (0P 차감)",
  dry_run: (count) =>
    `의뢰를 등록했습니다. 알림 ${count}건은 서버 콘솔에 dry-run으로 출력했으며 포인트는 차감되지 않았습니다.`,
  empty: () => "의뢰를 등록했습니다. 이 지역에 알림톡 수신 대상 승인 회원이 없습니다. (0P 차감)",
  skipped: () => "의뢰를 등록했습니다. 서비스 롤 키가 없어 알림 대상을 조회하지 못했습니다. (0P 차감)",
  failed: () => "의뢰는 등록됐지만 알림톡 발송에 실패해 포인트는 차감되지 않았습니다. 서버 로그를 확인해 주세요.",
  not_configured: () =>
    "의뢰는 등록됐지만 누오서포트 알림톡 채널·템플릿 설정이 완료되지 않아 알림톡을 보내지 못했고 포인트는 차감되지 않았습니다. 관리자에게 문의해 주세요.",
};

export default async function JobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; count?: string; charged?: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [session, query] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    searchParams,
  ]);
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.user) redirect(`/login?next=/jobs/${id}`);

  const isAdmin = Boolean(session.profile?.is_admin);
  const result = await getJobDetail(id, {
    userId: session.user.id,
    approved: session.profile?.status === "approved",
    isAdmin,
  });

  if (!result.ok && result.code === "not_found") notFound();

  const isRequesterOwner = Boolean(
    result.ok &&
      (result.job.isRequester ||
        (session.user && result.job.requesterId === session.user.id)),
  );

  const [applicantsResult, viewerApplied] = result.ok
    ? await Promise.all([
        isRequesterOwner || isAdmin
          ? listJobApplicants(id, { userId: session.user.id, isAdmin })
          : Promise.resolve({ applicants: [], schemaMissing: false }),
        !isRequesterOwner && result.job.status === "open"
          ? hasViewerApplied(id, session.user.id)
          : Promise.resolve(false),
      ])
    : [{ applicants: [], schemaMissing: false }, false];

  const noticeMode = query.notice as NotifyMode | undefined;
  const noticeCount = Number(query.count ?? 0);
  const noticeCharged = Number(query.charged ?? 0);

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader title="현장 의뢰" description="작업희망 신청 후 의뢰자가 작업자를 직접 선택해야 매칭되며, 담당자 연락처는 매칭 완료 후에만 공개됩니다." />
      {!result.ok ? (
        <div className="px-4 pt-4">
          {result.code === "not_approved" ? (
            <ApprovalGate status={session.profile?.status ?? "pending"} />
          ) : (
            <Notice tone="danger">{result.message}</Notice>
          )}
        </div>
      ) : (
        <JobBody
          job={{
            ...result.job,
            isRequester: isRequesterOwner,
          }}
          isAdmin={isAdmin}
          approved={session.profile?.status === "approved"}
          status={session.profile?.status ?? null}
          applicants={applicantsResult.applicants}
          viewerApplied={viewerApplied}
          notice={
            isRequesterOwner && noticeMode && noticeMode in notices
              ? notices[noticeMode](
                  Number.isFinite(noticeCount) ? noticeCount : 0,
                  Number.isFinite(noticeCharged) ? noticeCharged : 0,
                )
              : null
          }
        />
      )}
      <p className="mt-6 px-4 text-center">
        <Link href="/jobs" prefetch className="text-sm font-extrabold text-[#092044] underline decoration-[#c89516] decoration-2 underline-offset-4">
          의뢰 목록으로 이동
        </Link>
      </p>
    </div>
  );
}

function JobBody({
  job,
  approved,
  status,
  applicants,
  viewerApplied,
  notice,
  isAdmin,
}: {
  job: JobDetail;
  isAdmin: boolean;
  approved: boolean;
  status: MemberStatus | null;
  applicants: JobApplicant[];
  viewerApplied: boolean;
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
    <div className={`space-y-4 px-4 pt-4 ${canAccept ? "pb-24" : ""}`}>
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4 sm:p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <div className="flex items-center justify-between gap-3 border-b border-[#e8eef3] pb-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="shrink-0 rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-bold text-[#092044]">
                {job.workType}
              </span>
              <StatusPill status={displayStatus} />
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <h2 className="truncate text-xl font-extrabold text-[#092044]">
                {shortSido(job.sido)} {job.sigungu}
              </h2>
              <p className="shrink-0 text-xl font-extrabold tracking-tight text-[#092044]">
                {formatWon(job.fee)}원
              </p>
            </div>
          </div>
        </div>
        <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-3 text-[13px] sm:text-sm">
          <Row label="현장 지역" value={`${shortSido(job.sido)} ${job.sigungu}`} />
          <Row label="희망 방문" value={formatVisit(job.visitAt)} />
          {job.isRequester ? <Row label="알림 발송 대상" value={`${job.notifiedCount}명`} /> : null}
          {job.vanCompany ? <Row label="밴 사" value={job.vanCompany} /> : null}
          {job.posProgram ? <Row label="포스프로그램" value={job.posProgram} /> : null}
          <div className="col-span-2 mt-1">
            <Row label="작업 내용" value={job.description} />
          </div>
        </dl>
      </section>

      {job.status === "open" && job.lastCancelledAt && job.lastCancelReason ? (
        <Notice tone="warn">수락이 취소되어 다시 모집 중입니다. 사유: {job.lastCancelReason}</Notice>
      ) : null}
      {job.status === "open" && job.lastCancelledAt && !job.lastCancelReason ? (
        <Notice tone="warn">이전 수락이 취소되어 다시 모집 중입니다.</Notice>
      ) : null}
      {job.status === "open" && !job.isRequester ? (
        <Notice>작업희망을 신청하면 의뢰자가 지원자 중에서 직접 선택해 매칭을 확정합니다. 연락처는 매칭 확정 후에 공개됩니다.</Notice>
      ) : null}
      {job.isRequester && job.status === "open" && !job.lastCancelledAt ? <Notice>작업희망 신청을 기다리는 중입니다. 지원자가 1명이어도 아래에서 직접 선택해야 매칭이 확정됩니다.</Notice> : null}
      {job.completedAt ? <Notice tone="ok">작업 완료가 보고되었습니다.</Notice> : null}
      {job.completedAt && (job.isRequester || job.isAccepter) ? (
        <div id="job-rating" className="scroll-mt-4">
          <JobRatingCard
            jobId={job.id}
            completedAt={job.completedAt}
            isRequester={job.isRequester}
            isAccepter={job.isAccepter}
            workerLabel={job.accepterLabel}
            initialScore={job.jobRating?.score ?? null}
            initialRatedAt={job.jobRating?.createdAt ?? null}
          />
        </div>
      ) : null}
      {job.showContacts ? <ContactCards job={job} /> : null}
      {job.isRequester ? (
        <RequesterManagePanel
          jobId={job.id}
          status={job.status}
          completedAt={job.completedAt}
          applicants={applicants}
          fee={job.fee}
          sido={job.sido}
          sigungu={job.sigungu}
          notifiedCount={job.notifiedCount}
        />
      ) : null}
      {displayStatus === "matched" && !job.showContacts ? (
        <Notice tone="warn">{lateMessage ?? "이미 다른 회원이 수락했습니다."}</Notice>
      ) : null}
      {!canAccept && !approved && !job.isRequester ? <ApprovalGate status={status} /> : null}
      {canAccept ? (
        <AcceptPanel jobId={job.id} initialMessage={null} initialApplied={viewerApplied} />
      ) : null}
      {lateMessage ? <AcceptPanel jobId={job.id} initialMessage={lateMessage} canAccept={false} /> : null}
      {canFinish ? <LifecyclePanel jobId={job.id} /> : null}
      {isAdmin ? (
        <AdminDeletePanel
          jobId={job.id}
          jobLabel={`${job.requesterLabel ?? "회원사"} · ${shortSido(job.sido)} ${job.sigungu} · ${job.workType}`}
        />
      ) : null}
    </div>
  );
}

function ContactCards({
  job,
}: {
  job: {
    id: string;
    matchedProfileId: string | null;
    accepterHasIdPhoto?: boolean;
    accepterIdPhotoKind?: IdPhotoKind;
    accepterRatingStats?: WorkerRatingStats | null;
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
        role="의뢰자 연락처"
        label={job.requesterLabel}
        name={job.requesterName}
        company={job.requesterCompany}
        phone={job.requesterPhone}
      />
      <ContactCard
        role="매칭 작업자 (수락자) 연락처"
        label={job.accepterLabel}
        name={job.accepterName}
        company={job.accepterCompany}
        phone={job.accepterPhone}
        photoSrc={
          job.accepterHasIdPhoto && job.matchedProfileId
            ? `/api/id-photo/${job.matchedProfileId}?jobId=${job.id}`
            : null
        }
        photoKind={job.accepterIdPhotoKind}
        ratingStats={job.accepterRatingStats}
        profileHref={job.matchedProfileId ? `/jobs/${job.id}/worker` : null}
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
  photoSrc,
  photoKind,
  ratingStats,
  profileHref,
}: {
  role: string;
  label: string | null;
  name: string | null;
  company: string | null;
  phone: string | null;
  photoSrc?: string | null;
  photoKind?: IdPhotoKind;
  ratingStats?: WorkerRatingStats | null;
  profileHref?: string | null;
}) {
  if (!phone) return null;
  const isLogo = photoKind === "company_logo";
  return (
    <section className="rounded-2xl border border-[#dfe6ee] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">{role}</p>

      <div className="mt-3 flex items-center gap-3.5">
        {photoSrc ? (
          <Link
            href={profileHref ?? "#"}
            prefetch
            className={`h-24 w-18 shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] shadow-xs ${
              isLogo ? "bg-white p-1" : "bg-[#f8fafc]"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photoSrc}
              alt={isLogo ? `${company ?? "업체"} 로고` : `${name ?? "작업자"} 증명사진`}
              className={`h-full w-full ${isLogo ? "object-contain" : "object-cover"}`}
            />
          </Link>
        ) : null}

        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-extrabold text-[#092044]">{label}</h3>
          <p className="mt-0.5 text-sm text-[#5c6d7e]">
            {company === "프리랜서" ? "프리랜서" : company} · {name}
          </p>
          {ratingStats ? (
            <div className="mt-1.5">
              <WorkerRatingBadge stats={ratingStats} size="sm" />
            </div>
          ) : null}
          {photoSrc ? (
            <span className="mt-1.5 inline-flex items-center rounded-md border border-[#bfe3dc] bg-[#f2fbf9] px-2 py-0.5 text-[11px] font-bold text-[#0f6b63]">
              {isLogo ? "업체 로고 등록 확인" : "증명사진 본인 확인 완료"}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {profileHref ? (
          <Link
            href={profileHref}
            prefetch
            className="flex h-11 items-center justify-center rounded-xl border border-[#c89516]/55 bg-[#fdf8ed] text-sm font-extrabold text-[#092044] transition active:bg-[#f6ebd0]"
          >
            작업자 등록 이미지 · 평점 · 프로필 상세 보기
          </Link>
        ) : null}
        <a
          href={`tel:${phone}`}
          className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
        >
          전화 걸기 · {formatPhone(phone)}
        </a>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold text-[#5c6d7e]">{label}</dt>
      <dd className="mt-1 whitespace-pre-wrap leading-6 text-[#122033]">{value}</dd>
    </div>
  );
}
