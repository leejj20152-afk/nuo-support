import { MarketDirectClient } from "@/app/market-direct/market-direct-client";
import { DirectTradeCreateTrigger } from "@/components/direct-trade-create-modal";
import { SetupGuide } from "@/components/setup-guide";
import { Notice } from "@/components/ui";
import { listDirectTradePosts } from "@/lib/direct-trade-data";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "직거래" };

export default async function MarketDirectPage({
  searchParams,
}: {
  searchParams: Promise<{ compose?: string }>;
}) {
  const [{ compose }, session, listResult] = await Promise.all([
    searchParams,
    getSessionContext({ includeRegions: true }),
    listDirectTradePosts({ limit: 300 }),
  ]);

  if (!session.configured) return <SetupGuide />;

  const isAdmin = Boolean(session.profile?.is_admin);
  const approved = session.profile?.status === "approved" || isAdmin;
  const firstRegion = session.regions[0];

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <header className="border-b border-[#e5ebf1] bg-white px-5 pt-5 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="border-l-2 border-[#c89516] pl-2 text-[11px] font-extrabold text-[#092044]">
              회원 직거래 장터
            </p>
            <h1 className="mt-1 text-xl font-extrabold tracking-tight text-[#092044]">
              직거래
            </h1>
            <p className="mt-1 break-keep text-xs leading-5 text-[#5c6d7e]">
              회원 간 POS·단말기·프린터·부품 직거래 및 나눔 장터입니다.
            </p>
          </div>
          <DirectTradeCreateTrigger
            isLoggedIn={Boolean(session.user)}
            approved={approved}
            memberStatus={session.profile?.status ?? null}
            defaultSido={firstRegion?.sido}
            defaultSigungu={firstRegion?.sigungu}
            initialOpen={compose === "1"}
          />
        </div>
      </header>

      <div className="space-y-3.5 px-4 pt-4">
        {!listResult.schemaReady && isAdmin ? (
          <Notice tone="warn">
            직거래 테이블이 아직 생성되지 않았습니다. Supabase SQL Editor에서{" "}
            <code className="font-bold">supabase/migrate-direct-trade.sql</code>을 1회 실행해 주세요.
          </Notice>
        ) : null}

        {listResult.error ? <Notice tone="danger">{listResult.error}</Notice> : null}

        <MarketDirectClient
          posts={listResult.posts}
          currentUserId={session.user?.id ?? null}
          isLoggedIn={Boolean(session.user)}
          approved={approved}
        />
      </div>
    </div>
  );
}
