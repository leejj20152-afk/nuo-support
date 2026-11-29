export default function AdDetailLoading() {
  return (
    <div className="min-h-full bg-[#07111f] pb-8 text-slate-100" aria-busy="true" aria-label="광고 상세 화면 불러오는 중">
      <div className="border-b border-white/[0.08] bg-[#081527]/90 px-4 py-3">
        <div className="h-7 w-20 animate-pulse rounded-full bg-white/10" />
      </div>
      <div className="space-y-4 px-4 pt-4">
        <div className="aspect-[10/3] w-full animate-pulse rounded-3xl bg-[#0d1f3a]" />
        <div className="rounded-3xl border border-white/[0.08] bg-[#0d1f3a] p-5">
          <div className="h-4 w-24 animate-pulse rounded-full bg-white/10" />
          <div className="mt-3 h-7 w-4/5 animate-pulse rounded-lg bg-white/15" />
          <div className="mt-4 space-y-2.5">
            <div className="h-4 w-full animate-pulse rounded bg-white/10" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-white/10" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-white/10" />
          </div>
        </div>
      </div>
    </div>
  );
}
