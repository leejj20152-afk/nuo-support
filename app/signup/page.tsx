import Link from "next/link";
import { redirect } from "next/navigation";
import { SignupForm } from "@/app/signup/signup-form";
import { SetupGuide } from "@/components/setup-guide";
import { PageHeader } from "@/components/ui";
import { getSessionUser } from "@/lib/session";

export const metadata = { title: "회원가입" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ agreed?: string }>;
}) {
  const [params, session] = await Promise.all([searchParams, getSessionUser()]);
  if (!session.configured) return <SetupGuide />;
  if (session.user) redirect("/me");

  const initialAgreed = params.agreed === "1";

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="회원가입"
        description="업체 관계자 또는 개인 프리랜서로 사업자·담당자 정보와 활동 지역을 등록합니다."
      />
      <SignupForm initialAgreed={initialAgreed} />
      <p className="px-4 pt-1 text-center text-sm text-[#5c6d7e]">
        이미 계정이 있으신가요?{" "}
        <Link
          href="/login"
          prefetch
          className="font-extrabold text-[#092044] underline decoration-[#c89516] decoration-2 underline-offset-4"
        >
          로그인
        </Link>
      </p>
    </div>
  );
}
