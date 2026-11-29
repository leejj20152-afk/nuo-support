export default function HomeLoading() {
  return (
    <div className="min-h-full bg-[#07111f] text-slate-100" aria-busy="true" aria-label="홈 화면 불러오는 중">
      <div className="border-b border-white/[0.07] bg-[#081527]/85 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="h-5 w-36 animate-pulse rounded-full bg-white/10" />
          <div className="h-6 w-20 animate-pulse rounded-full bg-white/10" />
        </div>
      </div>

      <div className="space-y-4 px-4 py-4">
        <div className="aspect-[10/3] min-h-[144px] w-full animate-pulse rounded-3xl border border-white/10 bg-[#0d1f3a]" />

        <div className="rounded-3xl border border-white/[0.08] bg-[#0c1b33] p-4">
          <div className="h-5 w-24 animate-pulse rounded-full bg-white/10" />
          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <div className="min-h-[96px] animate-pulse rounded-2xl bg-[#071223]/80" />
            <div className="min-h-[96px] animate-pulse rounded-2xl bg-[#071223]/80" />
          </div>
        </div>

        <div className="rounded-3xl border border-white/[0.08] bg-[#0c1b33] p-4">
          <div className="h-5 w-24 animate-pulse rounded-full bg-white/10" />
          <div className="mt-3.5 min-h-[156px] animate-pulse rounded-2xl bg-[#071223]/80" />
        </div>

        <div className="rounded-3xl border border-white/[0.08] bg-[#0c1b33] p-4">
          <div className="h-5 w-24 animate-pulse rounded-full bg-white/10" />
          <div className="mt-3.5 min-h-[124px] animate-pulse rounded-2xl bg-[#071223]/80" />
        </div>
      </div>
    </div>
  );
}
