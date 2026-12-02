import Link from "next/link";
import { PosNewsManager } from "@/app/admin/news/news-manager";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { listAdminPosNews } from "@/lib/pos-news-data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "POS 소식" };

export default async function AdminPosNewsPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.profile?.is_admin || !session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="POS 소식" />
        <div className="px-4 pt-4">
          <Notice tone="danger">관리자만 접근할 수 있습니다.</Notice>
        </div>
      </div>
    );
  }

  const listed = await listAdminPosNews();

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="POS 소식"
        description="홈 헤더와 광고 배너 사이에 5줄로 보이는 뉴스·이슈를 등록합니다. 약 5초마다 다음 줄로 넘어갑니다."
      />
      <div className="space-y-3 px-4 pt-4">
        <Link href="/admin/settings" prefetch className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2">
          ← 관리자 설정으로 돌아가기
        </Link>
        {listed.error ? <Notice tone="danger">{listed.error}</Notice> : <PosNewsManager items={listed.items} />}
      </div>
    </div>
  );
}
