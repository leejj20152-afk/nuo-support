import { PageHeader } from "@/components/ui";

export default function JobDetailLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-8" aria-busy="true" aria-label="의뢰 상세 불러오는 중">
      <PageHeader title="현장 의뢰" description="작업희망 신청 후 의뢰자가 작업자를 직접 선택해야 매칭되며, 담당자 연락처는 매칭 완료 후에만 공개됩니다." />
      <div className="space-y-4 px-4 pt-4">
        <section className="animate-pulse rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="h-4 w-14 rounded bg-slate-200/80" />
              <div className="h-7 w-36 rounded bg-slate-200/80" />
            </div>
            <div className="h-6 w-16 rounded-full bg-slate-200/80" />
          </div>
          <div className="mt-4 h-7 w-32 rounded bg-slate-200/80" />
          <div className="mt-5 space-y-3">
            <div className="h-10 w-full rounded bg-slate-100" />
            <div className="h-10 w-full rounded bg-slate-100" />
            <div className="h-16 w-full rounded bg-slate-100" />
          </div>
        </section>
      </div>
    </div>
  );
}
