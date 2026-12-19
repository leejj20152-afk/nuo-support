import Link from "next/link";
import { notFound } from "next/navigation";
import { DirectTradeManagePanel } from "@/app/market-direct/[id]/direct-trade-manage-panel";
import { DirectTradePhotoGallery } from "@/app/market-direct/[id]/photo-gallery";
import { DirectTradeBuyerInterests } from "@/components/direct-trade-buyer-interests";
import { DirectTradeInterestActions } from "@/components/direct-trade-interest-actions";
import { DirectTradeRatingCard } from "@/components/direct-trade-rating-card";
import { DirectTradeMethodBadges } from "@/components/direct-trade-method-badges";
import { DirectTradeSellerAvatar } from "@/components/direct-trade-seller-avatar";
import { DirectTradeStatusPill } from "@/components/direct-trade-status-pill";
import { SetupGuide } from "@/components/setup-guide";
import {
  DIRECT_TRADE_AUTO_RATING_NOTICE,
  DIRECT_TRADE_RETENTION_NOTICE,
  directTradeConditionHint,
  formatDirectTradePrice,
  formatDirectTradeRegion,
} from "@/lib/direct-trade";
import { formatDirectTradeRatingAverage } from "@/lib/direct-trade-ratings";
import { getDirectTradeDetail } from "@/lib/direct-trade-data";
import {
  getViewerDirectTradeInterest,
  listDirectTradeInterestsForSeller,
} from "@/lib/direct-trade-interests-data";
import { formatDateDot, formatJoinYearMonth, formatPhone } from "@/lib/format";
import { isServiceApproved } from "@/lib/member-access";
import { formatScore10 } from "@/lib/rating-utils";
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
  const approved = isServiceApproved(session.profile);

  const detail = await getDirectTradeDetail(id, {
    userId: session.user?.id ?? null,
    approved,
    isAdmin,
  });

  if (!detail.post) notFound();

  const { post } = detail;
  const isLoggedIn = Boolean(session.user);
  const memberStatus = session.profile?.status ?? null;
  const isSeller = Boolean(session.user && session.user.id === post.sellerId);
  const canManage = isSeller || isAdmin;
  const isSold = post.status === "sold";
  const priceText = formatDirectTradePrice(post.price, post.isFree);
  const regionText = formatDirectTradeRegion(post.sido, post.sigungu);
  const sellerCleanPhone = post.sellerPhone ? post.sellerPhone.replace(/\D/g, "") : "";
  const smsPrefill = encodeURIComponent(`[누오서포트 직거래] '${post.title}' 보고 연락드립니다.`);
  const canViewSellerTrust = Boolean(isLoggedIn && approved);
  const reportHref = `/me/messages?reportPostId=${encodeURIComponent(post.id)}`;
  const ratingText =
    post.sellerRatingCount > 0
      ? `누적 ${post.sellerRatingTotal}점 · 평균 ${formatScore10(post.sellerRatingAverage)}/10 (평가 ${post.sellerRatingCount}건)`
      : "평점 이력 없음";
  const joinedText = post.sellerJoinedAt ? formatJoinYearMonth(post.sellerJoinedAt) : "";
  const canViewInterestList = isSeller || isAdmin;
  const [viewerInterest, interestItems] = await Promise.all([
    getViewerDirectTradeInterest(post.id, session.user?.id ?? null),
    canViewInterestList
      ? listDirectTradeInterestsForSeller({
          postId: post.id,
          sellerId: post.sellerId,
          viewerId: session.user?.id ?? null,
          isAdmin,
        })
      : Promise.resolve([]),
  ]);
  const buyerRecommendations = interestItems.map((item) => ({
    id: item.buyerId,
    label: item.buyerLabel,
    region: item.buyerRegion,
    note: item.note,
  }));
  const isDesignatedBuyer = Boolean(session.user && post.buyerId === session.user.id);
  const tradeRatingText =
    post.sellerDirectTradeRatingCount > 0
      ? `직거래 ★ ${formatDirectTradeRatingAverage(post.sellerDirectTradeRatingAverage)}/10 (평가 ${post.sellerDirectTradeRatingCount}건)`
      : null;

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
          isSold={isSold}
        />

        {/* 판매자/관리자 상태 변경 및 수정·삭제 패널 */}
        {canManage ? (
          <DirectTradeManagePanel
            post={post}
            isSeller={isSeller}
            initialEditOpen={edit === "1"}
            buyerRecommendations={buyerRecommendations}
          />
        ) : null}

        {canViewInterestList ? <DirectTradeBuyerInterests items={interestItems} /> : null}

        {isSold && isDesignatedBuyer ? (
          <DirectTradeRatingCard
            postId={post.id}
            sellerLabel={post.sellerLabel}
            initialScore={post.ratingScore}
            initialComment={post.ratingComment}
            initialRatedAt={post.ratingCreatedAt}
            initialAutoRated={post.ratingIsAuto}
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
              {isSold && post.completedAt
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
              <dd className="mt-1">
                <DirectTradeMethodBadges methods={post.tradeMethods} />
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

        {/* 판매자 정보 및 외부 연락(전화·문자) 전용 카드 (앱 내 회원 간 채팅·문의 없음) */}
        <section className="space-y-3.5 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            판매자 정보 · 연락하기
          </p>

          <div className="flex items-start gap-3">
            {canViewSellerTrust ? (
              <DirectTradeSellerAvatar
                sellerId={post.sellerId}
                label={post.sellerLabel}
                hasLogo={post.sellerHasLogo}
              />
            ) : null}
            <div className="min-w-0 flex-1">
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
              {canViewSellerTrust ? (
                <div className="mt-2 space-y-0.5 text-[12px] font-semibold leading-5 text-[#334155]">
                  <p>{ratingText}</p>
                  {tradeRatingText ? <p>{tradeRatingText}</p> : null}
                  <p>
                    작업 완료 {post.sellerCompletedCount}건
                    {joinedText ? ` · 가입 ${joinedText}` : ""}
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="border-t border-[#eef2f6] pt-3.5">
            {!isSeller && !isSold ? (
              <div className="mb-3">
                <DirectTradeInterestActions
                  postId={post.id}
                  applied={viewerInterest.applied}
                  isLoggedIn={isLoggedIn}
                  approved={approved}
                  memberStatus={memberStatus}
                />
              </div>
            ) : null}
            {isSeller ? (
              <p className="text-xs leading-5 text-[#5c6d7e]">
                본인이 등록한 물품입니다. 승인된 구매 희망 회원은 등록된 휴대전화·문자로 외부에서 직접 연락합니다.
              </p>
            ) : !isLoggedIn ? (
              <div>
                <p className="break-keep text-sm leading-6 text-[#5c6d7e]">
                  판매자 연락처(전화·문자) 확인은{" "}
                  <strong className="font-extrabold text-[#092044]">로그인한 승인 회원</strong>만 이용할 수 있습니다.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Link
                    href={`/login?next=/market-direct/${post.id}`}
                    prefetch
                    className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
                  >
                    로그인
                  </Link>
                  <Link
                    href="/signup"
                    prefetch
                    className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] active:bg-[#f8fafc]"
                  >
                    회원가입
                  </Link>
                </div>
              </div>
            ) : !approved ? (
              <p className="break-keep text-sm leading-6 text-[#5c6d7e]">
                {memberStatus === "rejected"
                  ? "가입 신청이 거절된 계정입니다. 승인된 회원만 판매자 연락처를 확인할 수 있습니다."
                  : "현재 가입 승인 대기 중입니다. 관리자 승인 완료 후 판매자 전화·문자 연락을 이용할 수 있습니다."}
              </p>
            ) : isSold ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-semibold text-slate-600">
                거래가 완료된 물품으로 판매자 연락이 마감되었습니다.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="rounded-xl border border-[#f0d48a] bg-[#fff8e8] px-3.5 py-3">
                  <p className="text-xs font-extrabold text-[#946c0a]">입금 전 확인하세요</p>
                  <ul className="mt-1.5 list-decimal space-y-1 pl-4 text-[11.5px] leading-5 text-[#7a5608]">
                    <li>업체명·대표자명과 계좌 예금주 일치 확인</li>
                    <li>장비 실물·작동 영상(날짜·업체명 메모) 확인</li>
                    <li>고가 장비는 대면 거래·택배 착불·은행 안전결제 권장</li>
                  </ul>
                </div>
                {sellerCleanPhone ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={`tel:${sellerCleanPhone}`}
                        className="flex h-11 items-center justify-center rounded-xl border border-[#092044] bg-white text-xs font-extrabold text-[#092044] active:bg-slate-50"
                      >
                        전화하기 · {formatPhone(sellerCleanPhone)}
                      </a>
                      <a
                        href={`sms:${sellerCleanPhone}?body=${smsPrefill}`}
                        className="flex h-11 items-center justify-center rounded-xl border border-[#092044] bg-white text-xs font-extrabold text-[#092044] active:bg-slate-50"
                      >
                        문자 보내기
                      </a>
                    </div>
                    <p className="text-[11px] leading-4 text-[#64748b]">
                      거래 문의 및 일정 조율은 외부 전화·문자 메시지로 직접 진행해 주세요.
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#64748b]">등록된 판매자 연락처가 없습니다.</p>
                )}
              </div>
            )}
          </div>

          {!isSeller ? (
            <div className="border-t border-[#eef2f6] pt-3.5">
              {isLoggedIn ? (
                <Link
                  href={reportHref}
                  prefetch
                  className="flex h-11 items-center justify-center rounded-xl border border-[#f1c4c0] bg-[#fef5f4] text-sm font-extrabold text-[#b42318] active:bg-[#fde8e6]"
                >
                  거래 문제·사기 신고
                </Link>
              ) : (
                <Link
                  href={`/login?next=${encodeURIComponent(reportHref)}`}
                  prefetch
                  className="flex h-11 items-center justify-center rounded-xl border border-[#f1c4c0] bg-[#fef5f4] text-sm font-extrabold text-[#b42318] active:bg-[#fde8e6]"
                >
                  거래 문제·사기 신고
                </Link>
              )}
              <p className="mt-2 break-keep text-[11px] leading-4.5 text-[#64748b]">
                거래 미이행·허위 매물 확인 시 계정 즉시 이용정지 및 등록 물품 차단 조치가 진행됩니다.
              </p>
            </div>
          ) : null}
        </section>

        {/* 직거래 유의 안내 */}
        <p className="break-keep rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-2.5 text-[11.5px] leading-5 text-[#5c6d7e]">
          누오서포트 직거래 장터는 회원 간 자율 거래 공간이며, 당사자 간 직거래 사고·분쟁·하자에 대해 책임을 지지 않습니다. {DIRECT_TRADE_RETENTION_NOTICE} {DIRECT_TRADE_AUTO_RATING_NOTICE}
        </p>
      </div>
    </div>
  );
}
