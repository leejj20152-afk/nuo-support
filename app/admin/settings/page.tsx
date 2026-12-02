import Link from "next/link";
import { RequestLockCard } from "@/app/admin/settings/request-lock-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { ADMIN_MENU_GROUPS } from "@/lib/admin-menu";
import { getSessionContext } from "@/lib/session";
import { isRequestSubmissionLocked } from "@/lib/service-settings";

export const metadata = { title: "관리자 설정" };

export default async function AdminSettingsPage() {
  const [session, submissionLocked] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    isRequestSubmissionLocked(),
  ]);
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.profile?.is_admin || !session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="관리자 설정" />
        <div className="px-4 pt-4">
          <Notice tone="danger">관리자만 접근할 수 있습니다.</Notice>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader title="관리자 설정" description="관리자 전용 설정·관리 기능에 한 곳에서 접근합니다." />
      <div className="space-y-5 px-4 pt-4">
        <RequestLockCard locked={submissionLocked} />
        {ADMIN_MENU_GROUPS.map((group) => (
          <section key={group.title} className="space-y-2">
            <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">{group.title}</h2>
            {group.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)] transition hover:border-[#cbd5e1] active:bg-[#f8fafc]"
              >
                <div className="min-w-0">
                  <p className={`text-sm font-extrabold ${item.tone === "danger" ? "text-[#b42318]" : "text-[#092044]"}`}>
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">{item.description}</p>
                </div>
                <span className="shrink-0 text-lg font-bold text-[#94a3b8]" aria-hidden="true">
                  ›
                </span>
              </Link>
            ))}
          </section>
        ))}
        <Link href="/me" prefetch className="block text-center text-xs font-bold text-[#5c6d7e] underline underline-offset-2">
          ← 내 정보로 돌아가기
        </Link>
      </div>
    </div>
  );
}
