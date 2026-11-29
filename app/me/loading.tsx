import { PageHeader } from "@/components/ui";

export default function MeLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-8" aria-busy="true" aria-label="내 정보 불러오는 중">
      <PageHeader title="내 정보" description="등록된 회원 정보 및 활동 가능 지역 현황입니다." />
      <div className="space-y-4 px-4 pt-4">
        <section className="animate-pulse rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="h-3.5 w-16 rounded bg-slate-200/80" />
              <div className="h-6 w-36 rounded bg-slate-200/80" />
            </div>
            <div className="h-6 w-14 rounded-full bg-slate-200/80" />
          </div>
          <div className="mt-4 space-y-2.5">
            <div className="h-4 w-full rounded bg-slate-100" />
            <div className="h-4 w-full rounded bg-slate-100" />
            <div className="h-4 w-full rounded bg-slate-100" />
          </div>
        </section>
        <section className="animate-pulse rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="h-4 w-24 rounded bg-slate-200/80" />
          <div className="mt-3 flex flex-wrap gap-2">
            <div className="h-7 w-20 rounded-lg bg-slate-100" />
            <div className="h-7 w-24 rounded-lg bg-slate-100" />
          </div>
        </section>
      </div>
    </div>
  );
}
