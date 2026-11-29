import { PageHeader } from "@/components/ui";

export default function LoginLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-8" aria-busy="true" aria-label="로그인 화면 불러오는 중">
      <PageHeader title="로그인" description="승인된 계정으로 현장 의뢰를 등록하거나 수락합니다." />
      <div className="px-4 py-4">
        <div className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-13 animate-pulse rounded-xl bg-slate-200/80" />
        </div>
      </div>
    </div>
  );
}
