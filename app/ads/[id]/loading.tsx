export default function AdDetailLoading() {
  return (
    <div className="min-h-full bg-[#f7f9fb] pb-8" aria-busy="true" aria-label="광고 상세 화면 불러오는 중">
      <div className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="h-7 w-20 animate-pulse rounded-lg bg-slate-200/80" />
      </div>
      <div className="space-y-4 px-4 pt-4">
        <div className="aspect-[10/3] w-full animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="h-4 w-20 animate-pulse rounded bg-slate-200/80" />
          <div className="mt-3 h-6 w-4/5 animate-pulse rounded bg-slate-200/80" />
          <div className="mt-4 space-y-2.5">
            <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      </div>
    </div>
  );
}
