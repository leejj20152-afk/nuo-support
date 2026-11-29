import { PageHeader } from "@/components/ui";

export default function SignupLoading() {
  return (
    <div aria-busy="true" aria-label="회원가입 화면 불러오는 중">
      <PageHeader title="회원가입" description="업체 관계자 또는 개인 프리랜서로 활동 지역을 등록합니다." />
      <div className="space-y-5 px-5 py-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="h-14 animate-pulse rounded-2xl border border-line bg-white" />
          <div className="h-14 animate-pulse rounded-2xl border border-line bg-white" />
        </div>
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-12 animate-pulse rounded-xl border border-line bg-white" />
        <div className="h-44 animate-pulse rounded-2xl border border-line bg-white" />
        <div className="h-14 animate-pulse rounded-2xl bg-navy/20" />
      </div>
    </div>
  );
}
