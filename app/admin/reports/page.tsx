import Link from "next/link";
import { AdminReportsClient, type AdminMemberReport } from "@/app/admin/reports/reports-client";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { isMemberReportStatus } from "@/lib/member-reports";
import { getSessionContext } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "불량회원 신고" };

function isStatus(value: string): value is AdminMemberReport["status"] {
  return isMemberReportStatus(value);
}

export default async function AdminReportsPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.profile?.is_admin || !session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="불량회원 신고" />
        <div className="px-4 pt-4">
          <Notice tone="danger">관리자만 접근할 수 있습니다.</Notice>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const listed = await supabase
    .from("member_reports")
    .select("id, reporter_id, business_number, company_name, reason, status, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  let reports: AdminMemberReport[] = [];
  const loadError = listed.error?.message ?? null;
  if (!listed.error) {
    const rows = listed.data ?? [];
    const reporterIds = [...new Set(rows.map((row) => row.reporter_id).filter(Boolean))];
    const names = new Map<string, string>();
    if (reporterIds.length > 0) {
      const profiles = await supabase
        .from("profiles")
        .select("id, company_name, contact_name")
        .in("id", reporterIds);
      for (const profile of profiles.data ?? []) {
        const label = [profile.company_name, profile.contact_name].filter(Boolean).join(" · ");
        names.set(profile.id, label || "회원");
      }
    }
    reports = rows.flatMap((row) => {
      if (!isStatus(row.status)) return [];
      return [
        {
          id: row.id,
          businessNumber: row.business_number,
          companyName: row.company_name,
          reason: row.reason,
          status: row.status,
          createdAt: row.created_at,
          reporterName: names.get(row.reporter_id) || "회원",
        },
      ];
    });
  }

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="불량회원 신고"
        description="접수된 신고의 대상 업체, 사업자번호, 사유와 처리 상태를 확인합니다."
      />
      <div className="space-y-3 px-4 pt-4">
        <Link href="/admin/settings" prefetch className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2">
          ← 관리자 설정으로 돌아가기
        </Link>
        {loadError ? <Notice tone="danger">신고 목록을 불러오지 못했습니다.</Notice> : <AdminReportsClient reports={reports} />}
      </div>
    </div>
  );
}
