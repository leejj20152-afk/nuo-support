import { MarketDirectClient } from "@/app/market-direct/market-direct-client";
import { SetupGuide } from "@/components/setup-guide";
import { Notice } from "@/components/ui";
import { listDirectTradeBlacklist } from "@/lib/direct-trade-blacklist-data";
import { listDirectTradePosts } from "@/lib/direct-trade-data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "직거래" };

export default async function MarketDirectPage({
  searchParams,
}: {
  searchParams: Promise<{ compose?: string }>;
}) {
  const [{ compose }, session] = await Promise.all([
    searchParams,
    getSessionContext({ includeRegions: true }),
  ]);
  const listResult = await listDirectTradePosts({
    limit: 300,
    viewerUserId: session.user?.id ?? null,
  });

  if (!session.configured) return <SetupGuide />;

  const isAdmin = Boolean(session.profile?.is_admin);
  const approved = session.profile?.status === "approved" || isAdmin;
  const blacklistResult = await listDirectTradeBlacklist({ approved, isAdmin });
  const firstRegion = session.regions[0];

  const topNotices =
    (!listResult.schemaReady && isAdmin) || listResult.error ? (
      <>
        {!listResult.schemaReady && isAdmin ? (
          <Notice tone="warn">
            직거래 테이블이 아직 생성되지 않았습니다. Supabase SQL Editor에서{" "}
            <code className="font-bold">supabase/migrate-direct-trade.sql</code>을 1회 실행해 주세요.
          </Notice>
        ) : null}
        {listResult.error ? <Notice tone="danger">{listResult.error}</Notice> : null}
      </>
    ) : null;

  return (
    <MarketDirectClient
      posts={listResult.posts}
      currentUserId={session.user?.id ?? null}
      isAdmin={isAdmin}
      isLoggedIn={Boolean(session.user)}
      approved={approved}
      memberStatus={session.profile?.status ?? null}
      defaultSido={firstRegion?.sido}
      defaultSigungu={firstRegion?.sigungu}
      initialComposeOpen={compose === "1"}
      topNotices={topNotices}
      blacklistItems={blacklistResult.items}
      blacklistCount={approved ? blacklistResult.count : 0}
      blacklistSchemaReady={blacklistResult.schemaReady}
      blacklistError={blacklistResult.error}
    />
  );
}
