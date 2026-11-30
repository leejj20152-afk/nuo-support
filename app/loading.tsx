export default function HomeLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc]" aria-busy="true" aria-label="홈 화면 불러오는 중">
      <div className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="h-5 w-24 animate-pulse rounded bg-slate-200/80" />
          <div className="h-7 w-20 animate-pulse rounded-lg bg-slate-200/80" />
        </div>
        <div className="mt-2 h-3.5 w-48 animate-pulse rounded bg-slate-200/70" />
      </div>

      <div className="space-y-4 px-4 py-4">
        <div className="aspect-[10/3] min-h-[140px] w-full animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl border border-[#e3eaf0] bg-white px-4 py-3">
            <div className="h-5 w-24 animate-pulse rounded bg-slate-200/80" />
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-200/80" />
          </div>
          <div className="h-32 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
          <div className="h-32 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        </div>
      </div>
    </div>
  );
}
