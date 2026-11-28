import Link from "next/link";
import { redirect } from "next/navigation";
import { SignupForm } from "@/app/signup/signup-form";
import { SetupGuide } from "@/components/setup-guide";
import { PageHeader } from "@/components/ui";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "회원가입" };

export default async function SignupPage() {
  const session = await getSessionContext();
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (session.user) redirect("/me");

  return (
    <div>
      <PageHeader title="회원가입" description="업체 관계자 또는 개인 프리랜서로 활동 지역을 등록합니다." />
      <SignupForm />
      <p className="px-5 pb-8 text-center text-sm text-mute">
        이미 계정이 있나요?{" "}
        <Link href="/login" className="font-bold text-navy">
          로그인
        </Link>
      </p>
    </div>
  );
}
