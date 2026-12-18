export default function MarketDirectDetailLoading() {
  return (
    <div className="min-h-full space-y-4 bg-[#f8fafc] pb-8">
      <div className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="h-8 w-24 animate-pulse rounded-lg bg-[#e2e8f0]" />
      </div>
      <div className="space-y-4 px-4">
        <div className="aspect-[4/3] w-full animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-52 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-24 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="h-44 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
      </div>
    </div>
  );
}
