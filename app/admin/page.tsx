import { AdminPanel } from "@/app/admin/admin-panel";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { getBanners, listMembers } from "@/lib/data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "관리자" };

export default async function AdminPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.profile?.is_admin) {
    return (
      <div className="pb-6">
        <PageHeader title="관리자" />
        <div className="mt-4 px-5">
          <Notice tone="danger">관리자만 들어올 수 있습니다. ADMIN_EMAILS 또는 프로필의 관리자 지정이 필요합니다.</Notice>
        </div>
      </div>
    );
  }

  const [{ members, error }, banners] = await Promise.all([listMembers(), getBanners()]);

  return (
    <div>
      <PageHeader title="승인 관리" description="가입 신청을 확인하고 한 번에 승인하거나 거절합니다." />
      {error ? (
        <div className="px-5">
          <Notice tone="danger">회원 목록을 불러오지 못했습니다.</Notice>
        </div>
      ) : (
        <AdminPanel members={members} banners={banners} />
      )}
    </div>
  );
}
