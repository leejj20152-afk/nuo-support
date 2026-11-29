import { PageHeader } from "@/components/ui";

export default function JobsLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-6" aria-busy="true" aria-label="의뢰 목록 불러오는 중">
      <PageHeader title="의뢰" description="같은 활동 지역의 승인 회원이 등록한 의뢰를 확인하고 수락합니다." />
      <div className="px-4 pt-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-white p-1">
          <div className="flex h-10 items-center justify-center rounded-lg bg-[#092044] text-sm font-bold text-white">
            내 지역 의뢰
          </div>
          <div className="flex h-10 items-center justify-center rounded-lg text-sm font-bold text-[#5c6d7e]">
            내 의뢰
          </div>
        </div>
      </div>
      <div className="mt-3.5 space-y-3 px-4">
        {[0, 1, 2].map((index) => (
          <div key={index} className="animate-pulse rounded-2xl border border-[#e3eaf0] bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="h-4 w-12 rounded bg-slate-200/80" />
                <div className="h-5 w-28 rounded bg-slate-200/80" />
              </div>
              <div className="h-5 w-20 rounded bg-slate-200/80" />
            </div>
            <div className="mt-3 h-4 w-36 rounded bg-slate-100" />
            <div className="mt-2 h-4 w-5/6 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  );
}
