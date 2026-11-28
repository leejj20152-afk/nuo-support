import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/app/login/login-form";
import { SetupGuide } from "@/components/setup-guide";
import { PageHeader } from "@/components/ui";
import { safeNextPath } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "로그인" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const session = await getSessionContext();
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (session.user) redirect(nextPath);

  return (
    <div>
      <PageHeader title="로그인" description="승인된 계정으로 의뢰를 등록하거나 수락합니다." />
      <LoginForm nextPath={nextPath} />
      <p className="px-5 pb-6 text-center text-sm text-mute">
        계정이 없나요?{" "}
        <Link href="/signup" className="font-bold text-navy">
          회원가입
        </Link>
      </p>
    </div>
  );
}
