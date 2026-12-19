import { JobForm } from "@/app/jobs/new/job-form";
import { ApprovalGate } from "@/components/approval-gate";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { REQUEST_SUBMISSION_LOCKED_MESSAGE } from "@/lib/request-lock";
import { getSessionContext } from "@/lib/session";
import { isRequestSubmissionLocked } from "@/lib/service-settings";

export const metadata = { title: "의뢰 등록" };

export default async function NewJobPage() {
  const [session, submissionLocked] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    isRequestSubmissionLocked(),
  ]);
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  const isAdmin = Boolean(session.profile?.is_admin);
  const canSubmit = session.profile?.status === "approved" && !session.profile.suspended_at;
  const lockedForMember = submissionLocked && !isAdmin;

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="의뢰 등록"
        description="현장 정보와 외주용역비를 입력해 등록하면 해당 지역 담당자에게 앱 푸시 알림이 무료로 발송됩니다."
      />
      {canSubmit && lockedForMember ? (
        <div className="px-4 pt-4">
          <Notice tone="warn">{REQUEST_SUBMISSION_LOCKED_MESSAGE}</Notice>
        </div>
      ) : canSubmit ? (
        <JobForm />
      ) : (
        <div className="px-4 pt-4">
          <ApprovalGate status={session.profile?.status ?? null} />
        </div>
      )}
    </div>
  );
}
