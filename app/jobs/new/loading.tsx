import { PageHeader } from "@/components/ui";

export default function NewJobLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-8" aria-busy="true" aria-label="의뢰 등록 화면 불러오는 중">
      <PageHeader title="의뢰 등록" description="현장 정보와 외주용역비를 등록하면 해당 지역 승인 회원에게 알림이 발송됩니다." />
      <div className="px-4 py-4">
        <div className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="grid grid-cols-2 gap-2">
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          </div>
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-13 animate-pulse rounded-xl bg-slate-200/80" />
        </div>
      </div>
    </div>
  );
}
