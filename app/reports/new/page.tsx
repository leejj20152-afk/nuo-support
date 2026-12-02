import Link from "next/link";
import { redirect } from "next/navigation";
import { MemberReportForm } from "@/app/reports/new/report-form";
import { SetupGuide } from "@/components/setup-guide";
import { PageHeader } from "@/components/ui";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "불량회원 신고" };

export default async function NewMemberReportPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.user || !session.profile) {
    redirect("/login?next=/reports/new");
  }

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="불량회원 신고"
        description="사업자번호, 업체명, 신고 사유를 남기면 관리자에게 전달됩니다."
      />
      <div className="space-y-3 px-4 pt-4">
        <MemberReportForm />
        <Link href="/me" prefetch className="block text-center text-xs font-bold text-[#5c6d7e] underline underline-offset-2">
          ← 내 정보로 돌아가기
        </Link>
      </div>
    </div>
  );
}
