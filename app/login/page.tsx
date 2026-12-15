import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/app/login/login-form";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { safeNextPath } from "@/lib/format";
import { getSessionUser } from "@/lib/session";

export const metadata = { title: "로그인" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; withdrawn?: string }>;
}) {
  const [params, session] = await Promise.all([searchParams, getSessionUser()]);
  const nextPath = safeNextPath(params.next);
  if (!session.configured) return <SetupGuide />;
  if (session.user) redirect(nextPath);

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader title="로그인" description="승인된 계정으로 현장 의뢰를 등록하거나 수락합니다." />
      {params.withdrawn === "1" ? (
        <div className="px-4 pt-4">
          <Notice tone="ok">
            회원 탈퇴가 정상적으로 완료되었습니다. 푸시 알림 수신 및 매칭 대상에서 제외되었으며 세션이 종료되었습니다.
          </Notice>
        </div>
      ) : null}
      <LoginForm nextPath={nextPath} />
      <p className="px-4 pt-1 text-center text-sm text-[#5c6d7e]">
        아직 계정이 없으신가요?{" "}
        <Link href="/signup" prefetch className="font-extrabold text-[#092044] underline decoration-[#c89516] decoration-2 underline-offset-4">
          회원가입
        </Link>
      </p>
    </div>
  );
}
