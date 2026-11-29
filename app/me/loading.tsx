import { PageHeader } from "@/components/ui";

export default function MeLoading() {
  return (
    <div className="pb-6" aria-busy="true" aria-label="내 정보 불러오는 중">
      <PageHeader title="내 정보" />
      <div className="mt-4 space-y-4 px-5">
        <section className="animate-pulse rounded-3xl border border-line bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="h-3.5 w-16 rounded bg-line/70" />
              <div className="h-6 w-36 rounded-lg bg-line/80" />
            </div>
            <div className="h-6 w-14 rounded-full bg-line/70" />
          </div>
          <div className="mt-4 space-y-2.5">
            <div className="h-4 w-full rounded bg-line/60" />
            <div className="h-4 w-full rounded bg-line/60" />
            <div className="h-4 w-full rounded bg-line/60" />
            <div className="h-4 w-full rounded bg-line/60" />
          </div>
        </section>
        <section className="animate-pulse rounded-3xl border border-line bg-white p-5">
          <div className="h-4 w-24 rounded bg-line/80" />
          <div className="mt-3 flex flex-wrap gap-2">
            <div className="h-7 w-20 rounded-full bg-line/60" />
            <div className="h-7 w-24 rounded-full bg-line/60" />
            <div className="h-7 w-20 rounded-full bg-line/60" />
          </div>
        </section>
      </div>
    </div>
  );
}
