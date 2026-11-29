import { PageHeader } from "@/components/ui";

export default function SignupLoading() {
  return (
    <div className="min-h-full bg-[#f8fafc] pb-8" aria-busy="true" aria-label="회원가입 화면 불러오는 중">
      <PageHeader
        title="회원가입"
        description="업체 관계자 또는 개인 프리랜서로 사업자·담당자 정보와 활동 지역을 등록합니다."
      />
      <div className="space-y-4 px-4 py-4">
        <div className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="mx-auto h-5 w-44 animate-pulse rounded bg-slate-200/80" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-11/12 animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-10/12 animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
        </div>
        <div className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5">
          <div className="h-4 w-32 animate-pulse rounded bg-slate-200/80" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
        </div>
        <div className="h-56 animate-pulse rounded-2xl border border-[#e3eaf0] bg-white" />
      </div>
    </div>
  );
}
