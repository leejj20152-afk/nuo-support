export default function MarketDirectLoading() {
  return (
    <div className="min-h-full space-y-3 bg-[#f8fafc]">
      <div className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="h-5 w-14 animate-pulse rounded bg-[#e2e8f0]" />
          <div className="h-3.5 w-44 animate-pulse rounded bg-[#edf2f7]" />
        </div>
      </div>
      <div className="space-y-3 px-4 pb-28">
        <div className="h-24 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white"
            >
              <div className="aspect-square w-full animate-pulse bg-[#e8eef3]" />
              <div className="space-y-2 p-2.5">
                <div className="h-3 w-20 animate-pulse rounded bg-[#edf2f7]" />
                <div className="h-4 w-full animate-pulse rounded bg-[#e2e8f0]" />
                <div className="h-4 w-16 animate-pulse rounded bg-[#edf2f7]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
