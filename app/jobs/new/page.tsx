import { JobForm } from "@/app/jobs/new/job-form";
import { ApprovalGate } from "@/components/approval-gate";
import { SetupGuide } from "@/components/setup-guide";
import { PageHeader } from "@/components/ui";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "의뢰 등록" };

export default async function NewJobPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="의뢰 등록"
        description="현장 정보와 외주용역비를 입력하고 알림톡 발송 여부(건당 30P) 또는 앱 전용 등록(0P)을 선택합니다."
      />
      {session.profile?.status === "approved" ? (
        <JobForm initialPoints={session.profile.points} />
      ) : (
        <div className="px-4 pt-4">
          <ApprovalGate status={session.profile?.status ?? null} />
        </div>
      )}
    </div>
  );
}
