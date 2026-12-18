export default function MarketDirectLoading() {
  return (
    <div className="min-h-full space-y-3 bg-[#f8fafc] pb-20">
      <div className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-14 animate-pulse rounded bg-[#e2e8f0]" />
          <div className="h-3.5 w-44 animate-pulse rounded bg-[#edf2f7]" />
        </div>
      </div>
      <div className="space-y-3 px-4">
        <div className="h-24 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-28 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-28 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-28 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
      </div>
    </div>
  );
}
