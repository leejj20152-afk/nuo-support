import Link from "next/link";
import { notFound } from "next/navigation";
import { DirectTradeInquiryPanel } from "@/app/market-direct/[id]/direct-trade-inquiry-panel";
import { DirectTradeManagePanel } from "@/app/market-direct/[id]/direct-trade-manage-panel";
import { DirectTradePhotoGallery } from "@/app/market-direct/[id]/photo-gallery";
import { DirectTradeStatusPill } from "@/components/direct-trade-status-pill";
import { SetupGuide } from "@/components/setup-guide";
import {
  DIRECT_TRADE_SOLD_RETENTION_DAYS,
  directTradeConditionHint,
  formatDirectTradePrice,
  formatDirectTradeRegion,
} from "@/lib/direct-trade";
import { getDirectTradeDetail } from "@/lib/direct-trade-data";
import { formatDateDot } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "직거래 상세" };

export default async function MarketDirectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const [{ id }, { edit }, session] = await Promise.all([
    params,
    searchParams,
    getSessionContext({ includeRegions: false }),
  ]);

  if (!session.configured) return <SetupGuide />;

  const isAdmin = Boolean(session.profile?.is_admin);
  const approved = session.profile?.status === "approved" || isAdmin;

  const detail = await getDirectTradeDetail(id, {
    userId: session.user?.id ?? null,
    approved,
    isAdmin,
  });

  if (!detail.post) notFound();

  const { post, inquiries } = detail;
  const isSeller = Boolean(session.user && session.user.id === post.sellerId);
  const canManage = isSeller || isAdmin;
  const priceText = formatDirectTradePrice(post.price, post.isFree);
  const regionText = formatDirectTradeRegion(post.sido, post.sigungu);

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8 text-[#122033]">
      {/* 상단 고정 바 */}
      <header className="sticky top-0 z-20 border-b border-[#e5ebf1] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/market-direct"
            prefetch
            className="inline-flex items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
          >
            <span aria-hidden="true">‹</span> 직거래 목록
          </Link>
          <DirectTradeStatusPill status={post.status} />
        </div>
      </header>

      <div className="space-y-4 px-4 pt-4">
        {/* 사진 갤러리 */}
        <DirectTradePhotoGallery
          imageUrls={post.imageUrls}
          title={post.title}
          category={post.category}
          isSold={post.status === "sold"}
        />

        {/* 판매자/관리자 상태 변경 및 수정·삭제 패널 */}
        {canManage ? (
          <DirectTradeManagePanel
            post={post}
            isSeller={isSeller}
            initialEditOpen={edit === "1"}
          />
        ) : null}

        {/* 물품 핵심 정보 카드 */}
        <article className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-md border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-xs font-extrabold text-[#092044]">
                {post.category}
              </span>
              <DirectTradeStatusPill status={post.status} compact />
            </div>
            <span className="text-xs font-medium text-[#64748b]">
              등록일 {formatDateDot(post.createdAt)}
              {post.status === "sold" && post.completedAt
                ? ` · 완료일 ${formatDateDot(post.completedAt)}`
                : ""}
            </span>
          </div>

          <h1 className="mt-3 break-keep text-lg font-extrabold leading-snug text-[#092044] sm:text-xl">
            {post.title}
          </h1>

          <div className="mt-2.5">
            {post.isFree ? (
              <span className="inline-flex items-center rounded-xl border border-[#c89516]/60 bg-[#fdf8ed] px-3 py-1 text-base font-extrabold text-[#946c0a]">
                무료 나눔
              </span>
            ) : (
              <p className="text-xl font-extrabold tracking-tight tabular-nums text-[#092044]">
                {priceText}
              </p>
            )}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-[#eef2f6] bg-[#f8fafc] p-3.5 text-xs">
            <div>
              <dt className="font-medium text-[#64748b]">물품 상태</dt>
              <dd className="mt-0.5 font-extrabold text-[#092044]">
                {post.itemCondition}급{" "}
                <span className="font-medium text-[#5c6d7e]">
                  ({directTradeConditionHint(post.itemCondition).split(" · ")[0]})
                </span>
              </dd>
            </div>
            <div>
              <dt className="font-medium text-[#64748b]">거래 방식</dt>
              <dd className="mt-0.5 font-extrabold text-[#092044]">
                {post.tradeMethod === "택배 가능" ? "직거래 · 택배 가능" : "직거래"}
              </dd>
            </div>
            <div className="col-span-2 border-t border-[#e8eef3] pt-2">
              <dt className="font-medium text-[#64748b]">희망 거래 지역</dt>
              <dd className="mt-0.5 font-extrabold text-[#092044]">{regionText}</dd>
            </div>
          </dl>

          <div className="mt-4 border-t border-[#e8eef3] pt-4 text-sm leading-7 whitespace-pre-wrap break-keep text-[#1e293b]">
            {post.description}
          </div>
        </article>

        {/* 판매자 정보 카드 (기본 노출 범위만 제공) */}
        <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            판매자 정보
          </p>
          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="truncate text-base font-extrabold text-[#092044]">
                  {post.sellerLabel}
                </p>
                {post.sellerMemberType ? (
                  <span className="rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#092044]">
                    {post.sellerMemberType === "freelancer" ? "개인 프리랜서" : "업체 회원"}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-[#5c6d7e]">
                주요 활동 권역: {post.sellerRegionSummary}
              </p>
            </div>
          </div>
        </section>

        {/* 문의 및 거래 제안 패널 */}
        <DirectTradeInquiryPanel
          post={post}
          inquiries={inquiries}
          isLoggedIn={Boolean(session.user)}
          approved={approved}
          memberStatus={session.profile?.status ?? null}
          isSeller={isSeller}
          isAdmin={isAdmin}
        />

        {/* 직거래 유의 안내 */}
        <p className="break-keep rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-2.5 text-[11.5px] leading-5 text-[#5c6d7e]">
          누오서포트 직거래 장터는 회원 간 자율 거래 공간이며, 당사자 간 직거래 사고·분쟁·하자에 대해 책임을 지지 않습니다. 거래완료 게시글은 완료 후 3개월({DIRECT_TRADE_SOLD_RETENTION_DAYS}일) 뒤 순차 자동 영구 삭제됩니다.
        </p>
      </div>
    </div>
  );
}
