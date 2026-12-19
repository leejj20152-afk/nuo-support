export default function JobsLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-28" aria-busy="true" aria-label="의뢰 목록 불러오는 중">
      <header className="border-b border-[#e5ebf1] bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h1 className="shrink-0 border-l-2 border-[#c89516] pl-2 text-[17px] font-extrabold leading-none tracking-tight whitespace-nowrap text-[#092044] sm:text-lg">
            내 의뢰
          </h1>
          <p className="min-w-0 truncate whitespace-nowrap text-[11.5px] font-medium leading-none tracking-tight text-[#5c6d7e] sm:text-xs">
            활동 지역 의뢰 확인·지원 및 새 현장 의뢰등록
          </p>
        </div>
      </header>
      <div className="px-4 pt-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1">
          <div className="flex h-10 items-center justify-center rounded-lg bg-[#092044] px-1 text-xs font-bold text-white">
            내 지역 의뢰
          </div>
          <div className="flex h-10 items-center justify-center rounded-lg px-1 text-xs font-bold text-[#5c6d7e]">
            내가 의뢰한 건
          </div>
          <div className="flex h-10 items-center justify-center rounded-lg px-1 text-xs font-bold text-[#5c6d7e]">
            내가 작업한 건
          </div>
        </div>
      </div>
      <div className="mt-3 space-y-3 px-4">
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
