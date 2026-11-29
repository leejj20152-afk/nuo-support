import { PageHeader } from "@/components/ui";

export default function LoginLoading() {
  return (
    <div aria-busy="true" aria-label="로그인 화면 불러오는 중">
      <PageHeader title="로그인" description="승인된 계정으로 의뢰를 등록하거나 수락합니다." />
      <div className="space-y-4 px-5 py-4">
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-14 animate-pulse rounded-2xl bg-navy/20" />
      </div>
    </div>
  );
}
