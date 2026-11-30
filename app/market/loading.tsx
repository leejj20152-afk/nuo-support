export default function MarketLoading() {
  return (
    <div className="min-h-full space-y-4 bg-[#f8fafc] pb-8">
      <div className="border-b border-[#e5ebf1] bg-white px-5 pt-6 pb-4">
        <div className="h-6 w-20 animate-pulse rounded-lg bg-[#e2e8f0]" />
        <div className="mt-2 h-4 w-56 animate-pulse rounded-lg bg-[#edf2f7]" />
      </div>
      <div className="space-y-3.5 px-4">
        <div className="h-14 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-44 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-44 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
      </div>
    </div>
  );
}
