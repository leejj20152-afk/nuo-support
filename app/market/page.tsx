import Link from "next/link";
import { MarketClient } from "@/app/market/market-client";
import { SetupGuide } from "@/components/setup-guide";
import { getMarketAdSlides, getMyAdPermission } from "@/lib/ads";
import { isAdMarketCategory } from "@/lib/ads-constants";
import { getSessionContext } from "@/lib/session";
import type { AdMarketCategory } from "@/lib/types";

export const metadata = { title: "마켓" };

export default async function MarketPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const [{ category: rawCategory }, session, marketData] = await Promise.all([
    searchParams,
    getSessionContext({ includeRegions: false }),
    getMarketAdSlides(),
  ]);

  if (!session.configured) return <SetupGuide />;

  const isAdmin = Boolean(session.profile?.is_admin);
  const myPerm =
    session.user && !isAdmin ? await getMyAdPermission(session.user.id) : null;
  const canManageAds = isAdmin || Boolean(myPerm?.active);

  const initialCategory: AdMarketCategory | "전체" = isAdMarketCategory(rawCategory)
    ? rawCategory
    : "전체";

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <header className="border-b border-[#e5ebf1] bg-white px-4 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold leading-tight tracking-tight text-[#092044]">마켓</h1>
            <p className="mt-0.5 text-xs leading-4 text-[#5c6d7e]">
              제휴 업체 홍보 배너 및 카테고리별 파트너 안내를 확인하세요.
            </p>
          </div>
          {canManageAds ? (
            <Link
              href="/ads/manage"
              prefetch
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-lg border border-[#c89516]/45 bg-[#fdf8ed] px-2.5 text-[11px] font-extrabold text-[#092044] transition active:bg-[#f8efe0]"
            >
              배너 관리
            </Link>
          ) : null}
        </div>
      </header>

      <MarketClient
        slides={marketData.slides}
        initialCategory={initialCategory}
        canManageAds={canManageAds}
      />
    </div>
  );
}
