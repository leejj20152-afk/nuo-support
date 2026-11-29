import { PageHeader } from "@/components/ui";

export default function JobDetailLoading() {
  return (
    <div className="pb-6" aria-busy="true" aria-label="의뢰 상세 불러오는 중">
      <PageHeader title="현장 의뢰" description="수락은 선착순 1명입니다. 연락처는 매칭된 뒤에만 공개됩니다." />
      <div className="mt-2 space-y-4 px-5">
        <section className="animate-pulse rounded-3xl border border-line bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="h-3.5 w-14 rounded bg-line/70" />
              <div className="h-7 w-36 rounded-lg bg-line/80" />
            </div>
            <div className="h-6 w-16 rounded-full bg-line/70" />
          </div>
          <div className="mt-4 h-8 w-32 rounded-lg bg-line/80" />
          <div className="mt-5 space-y-3">
            <div className="h-10 w-full rounded-lg bg-line/60" />
            <div className="h-10 w-full rounded-lg bg-line/60" />
            <div className="h-16 w-full rounded-lg bg-line/60" />
          </div>
        </section>
      </div>
    </div>
  );
}
