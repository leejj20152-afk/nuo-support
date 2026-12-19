import Link from "next/link";
import { ApprovalGate } from "@/components/approval-gate";
import { DirectTradeForm } from "@/components/direct-trade-form";
import { SetupGuide } from "@/components/setup-guide";
import { isServiceApproved } from "@/lib/member-access";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "직거래 물건 등록" };

export default async function NewMarketDirectPage() {
  const session = await getSessionContext({ includeRegions: true });
  if (!session.configured) return <SetupGuide />;

  const approved = isServiceApproved(session.profile);
  const firstRegion = session.regions[0];

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <header className="sticky top-0 z-20 border-b border-[#e5ebf1] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/market-direct"
            prefetch
            className="inline-flex items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
          >
            <span aria-hidden="true">‹</span> 직거래 목록
          </Link>
          <span className="text-xs font-extrabold text-[#092044]">물건 등록</span>
        </div>
      </header>

      {!session.user ? (
        <div className="px-4 pt-4">
          <ApprovalGate status={null} />
        </div>
      ) : !approved ? (
        <div className="px-4 pt-4">
          <ApprovalGate status={session.profile?.status ?? "pending"} />
        </div>
      ) : (
        <DirectTradeForm
          defaultSido={firstRegion?.sido}
          defaultSigungu={firstRegion?.sigungu}
        />
      )}
    </div>
  );
}
