import Link from "next/link";
import { AdminMessagesClient } from "@/app/admin/messages/admin-messages-client";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { listAllAdminMessagesForBoard } from "@/lib/admin-messages-data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "관리자 쪽지·건의 게시판" };

export default async function AdminMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; compose?: string }>;
}) {
  const [{ id, compose }, session] = await Promise.all([
    searchParams,
    getSessionContext({ includeRegions: false }),
  ]);

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  if (!session.profile?.is_admin || !session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="관리자 쪽지·건의 게시판" />
        <div className="px-4 pt-4">
          <Notice tone="danger">관리자만 접근할 수 있습니다.</Notice>
        </div>
      </div>
    );
  }

  const listed = await listAllAdminMessagesForBoard(400);

  return (
    <div className="min-h-full bg-[#f8fafc] pb-24">
      <AdminMessagesClient
        initialMessages={listed.messages}
        recipients={listed.recipients}
        schemaReady={listed.schemaReady}
        loadError={listed.error}
        initialOpenId={typeof id === "string" && id.trim() ? id.trim() : null}
        initialComposeOpen={compose === "1"}
      />
      <div className="mt-4 flex items-center justify-center gap-4 px-4">
        <Link
          href="/admin/settings"
          prefetch
          className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2"
        >
          ← 관리자 설정
        </Link>
        <Link
          href="/me"
          prefetch
          className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2"
        >
          내 정보로 이동
        </Link>
      </div>
    </div>
  );
}
