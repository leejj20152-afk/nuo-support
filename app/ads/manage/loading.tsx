export default function AdManageLoading() {
  return (
    <div className="space-y-4 px-5 py-6" aria-busy="true" aria-label="광고 관리 화면 불러오는 중">
      <div className="h-4 w-24 animate-pulse rounded bg-line/70" />
      <div className="h-8 w-52 animate-pulse rounded-lg bg-line/80" />
      <div className="h-16 animate-pulse rounded-2xl border border-line bg-white" />
      <div className="h-80 animate-pulse rounded-3xl border border-line bg-white" />
    </div>
  );
}
