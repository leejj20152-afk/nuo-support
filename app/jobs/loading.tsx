import { PageHeader } from "@/components/ui";

export default function JobsLoading() {
  return (
    <div className="pb-6" aria-busy="true" aria-label="의뢰 목록 불러오는 중">
      <PageHeader title="의뢰" description="같은 활동 지역의 승인 회원이 올린 의뢰를 함께 보고 수락합니다." />
      <div className="mt-4 grid grid-cols-2 gap-2 px-5">
        <div className="flex h-11 items-center justify-center rounded-xl bg-navy text-sm font-bold text-white">
          내 지역
        </div>
        <div className="flex h-11 items-center justify-center rounded-xl bg-white text-sm font-bold text-mute">
          내 의뢰
        </div>
      </div>
      <div className="mt-4 space-y-3 px-5">
        {[0, 1, 2].map((index) => (
          <div key={index} className="animate-pulse rounded-2xl border border-line bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="h-3.5 w-12 rounded bg-line/70" />
                <div className="h-5 w-28 rounded-md bg-line/80" />
              </div>
              <div className="h-5 w-20 rounded-md bg-line/80" />
            </div>
            <div className="mt-3 h-4 w-36 rounded bg-line/60" />
            <div className="mt-2.5 h-4 w-5/6 rounded bg-line/60" />
            <div className="mt-3 h-3.5 w-16 rounded bg-line/60" />
          </div>
        ))}
      </div>
    </div>
  );
}
