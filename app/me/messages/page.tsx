import Link from "next/link";
import { MemberMessagesClient } from "@/app/me/messages/member-messages-client";
import { SetupGuide } from "@/components/setup-guide";
import { Notice } from "@/components/ui";
import { listMemberAdminMessages } from "@/lib/admin-messages-data";
import { getDirectTradeReportPrefill } from "@/lib/direct-trade-data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "건의·제안 / 관리자 쪽지함" };

export default async function MemberMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; compose?: string; reportPostId?: string }>;
}) {
  const [{ id, compose, reportPostId }, session] = await Promise.all([
    searchParams,
    getSessionContext({ includeRegions: false }),
  ]);

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  if (!session.user || !session.profile) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <header className="border-b border-[#e5ebf1] bg-white px-4 py-3">
          <Link
            href="/me"
            prefetch
            className="inline-flex items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
          >
            <span aria-hidden="true">‹</span> 내 정보
          </Link>
        </header>
        <div className="px-4 pt-4">
          <Notice tone="warn">로그인한 회원만 건의·제안 및 관리자 쪽지함을 이용할 수 있습니다.</Notice>
        </div>
      </div>
    );
  }

  if (session.profile.is_admin) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <header className="border-b border-[#e5ebf1] bg-white px-4 py-3">
          <Link
            href="/me"
            prefetch
            className="inline-flex items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
          >
            <span aria-hidden="true">‹</span> 내 정보
          </Link>
        </header>
        <div className="space-y-3 px-4 pt-4">
          <Notice tone="info">
            관리자 계정은 전용 &lsquo;관리자 쪽지·건의 게시판&rsquo;에서 전체 회원의 건의·제안을 확인하고 쪽지를 발송할 수 있습니다.
          </Notice>
          <Link
            href="/admin/messages"
            prefetch
            className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
          >
            관리자 쪽지·건의 게시판 열기
          </Link>
        </div>
      </div>
    );
  }

  const listed = await listMemberAdminMessages(session.user.id, 200);
  const reportPrefill =
    typeof reportPostId === "string" && reportPostId.trim()
      ? await getDirectTradeReportPrefill(reportPostId.trim())
      : null;

  return (
    <MemberMessagesClient
      initialMessages={listed.messages}
      schemaReady={listed.schemaReady}
      loadError={listed.error}
      initialOpenId={typeof id === "string" && id.trim() ? id.trim() : null}
      initialComposeOpen={compose === "1" || Boolean(reportPrefill)}
      initialComposeDraft={
        reportPrefill
          ? {
              category: "기타",
              title: reportPrefill.title,
              body: reportPrefill.body,
            }
          : null
      }
    />
  );
}
