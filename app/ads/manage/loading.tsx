import { PageHeader } from "@/components/ui";

export default function AdManageLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-8" aria-busy="true" aria-label="광고 관리 화면 불러오는 중">
      <PageHeader title="슬라이드 광고 관리" description="홈 상단 슬라이드 배너와 세부 랜딩페이지를 불러오고 있습니다." />
      <div className="space-y-4 px-4 pt-4">
        <div className="h-16 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-80 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
      </div>
    </div>
  );
}
