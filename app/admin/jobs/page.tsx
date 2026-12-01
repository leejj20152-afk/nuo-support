import Link from "next/link";
import { AdminJobsClient } from "@/app/admin/jobs/admin-jobs-client";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { listAllJobsForAdmin } from "@/lib/data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "의뢰 관리" };

export default async function AdminJobsPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.profile?.is_admin || !session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="의뢰 관리" />
        <div className="px-4 pt-4">
          <Notice tone="danger">관리자만 접근할 수 있습니다.</Notice>
        </div>
      </div>
    );
  }

  const { jobs, error } = await listAllJobsForAdmin();

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="의뢰 관리 · 영구삭제"
        description="모든 상태(요청중·진행중·작업완료)의 의뢰를 조회하고, 필요한 경우 관리자 권한으로 영구삭제합니다."
      />
      <div className="px-4 pt-3">
        <Link href="/admin/settings" prefetch className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2">
          ← 관리자 설정으로 돌아가기
        </Link>
      </div>
      {error ? (
        <div className="px-4 pt-4">
          <Notice tone="danger">의뢰 목록을 불러오지 못했습니다.</Notice>
        </div>
      ) : (
        <AdminJobsClient jobs={jobs} />
      )}
    </div>
  );
}
