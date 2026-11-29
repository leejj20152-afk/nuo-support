import { PageHeader } from "@/components/ui";

export default function NewJobLoading() {
  return (
    <div aria-busy="true" aria-label="의뢰 등록 화면 불러오는 중">
      <PageHeader title="의뢰 등록" description="현장 정보와 외주용역비를 올리면 해당 지역 회원에게 알림이 갑니다." />
      <div className="space-y-4 px-5 py-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
          <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        </div>
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-28 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-14 animate-pulse rounded-2xl bg-navy/20" />
      </div>
    </div>
  );
}
