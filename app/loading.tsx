import { HomeHeroBanner } from "@/components/home-hero";

export default function HomeLoading() {
  return (
    <div>
      <HomeHeroBanner />
      <div className="space-y-4 px-5 py-5" aria-busy="true" aria-label="화면 불러오는 중">
        <div className="animate-pulse rounded-3xl border border-line bg-white p-5">
          <div className="h-4 w-24 rounded-md bg-line/70" />
          <div className="mt-3 h-6 w-44 rounded-lg bg-line/80" />
          <div className="mt-4 space-y-2.5">
            <div className="h-4 w-full rounded-md bg-line/60" />
            <div className="h-4 w-5/6 rounded-md bg-line/60" />
          </div>
        </div>
        <div className="h-14 animate-pulse rounded-2xl bg-navy/15" />
        <div className="space-y-3">
          <div className="animate-pulse rounded-2xl border border-line bg-white p-4">
            <div className="flex justify-between gap-3">
              <div className="space-y-2">
                <div className="h-3.5 w-12 rounded bg-line/70" />
                <div className="h-5 w-32 rounded-md bg-line/80" />
              </div>
              <div className="h-5 w-20 rounded-md bg-line/80" />
            </div>
            <div className="mt-3 h-4 w-36 rounded bg-line/60" />
            <div className="mt-2.5 h-4 w-full rounded bg-line/60" />
          </div>
        </div>
      </div>
    </div>
  );
}
