export default function HomeLoading() {
  return (
    <div className="min-h-full bg-[#f7f9fb]" aria-busy="true" aria-label="홈 화면 불러오는 중">
      <div className="border-b border-[#e5ebf1] bg-white px-4 py-3.5">
        <div className="flex items-center justify-between">
          <div className="h-5 w-40 animate-pulse rounded bg-slate-200/80" />
          <div className="h-7 w-24 animate-pulse rounded-lg bg-slate-200/80" />
        </div>
      </div>

      <div className="space-y-3.5 px-4 py-4">
        <div className="aspect-[10/3] min-h-[140px] w-full animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="grid grid-cols-2 gap-3">
          <div className="min-h-[104px] animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
          <div className="min-h-[104px] animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        </div>
        <div className="min-h-[168px] animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="min-h-[132px] animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
      </div>
    </div>
  );
}
