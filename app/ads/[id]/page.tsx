import Link from "next/link";
import { notFound } from "next/navigation";
import { SetupGuide } from "@/components/setup-guide";
import { getAdSlideDetail } from "@/lib/ads";
import { formatDateDot, formatPhone } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "제휴·광고 안내" };

export default async function AdDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string }>;
}) {
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;

  const detail = await getAdSlideDetail(id, {
    userId: session.user?.id ?? null,
    isAdmin: Boolean(session.profile?.is_admin),
  });

  if (!detail.slide) notFound();
  const { slide, canEdit, isExpired } = detail;

  const cleanBadge = slide.category || "기타";
  const backHref = from === "market" ? "/market" : "/";
  const backLabel = from === "market" ? "마켓으로" : "홈으로";

  const hasContactInfo = Boolean(
    slide.contact_name.trim() || slide.contact_phone.trim() || slide.cta_url || (slide.is_placeholder && canEdit),
  );

  return (
    <div className="min-h-full bg-[#f7f9fb] pb-8 text-[#122033]">
      {/* 화이트 상단 바 */}
      <header className="sticky top-0 z-20 border-b border-[#e5ebf1] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={backHref}
            prefetch
            className="inline-flex items-center gap-1 rounded-lg border border-[#d7e1e8] bg-white px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-slate-50"
          >
            <span aria-hidden="true">‹</span> {backLabel}
          </Link>

          {canEdit ? (
            <Link
              href={slide.is_placeholder ? "/ads/manage" : `/ads/manage?edit=${slide.id}`}
              prefetch
              className="inline-flex items-center rounded-lg border border-[#c89516]/45 bg-[#fdf9f0] px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-[#f8efe0]"
            >
              {slide.is_placeholder ? "새 배너 등록" : "이 광고 수정"}
            </Link>
          ) : null}
        </div>
      </header>

      <div className="space-y-4 px-4 pt-4">
        {isExpired ? (
          <div className="rounded-2xl border border-[#c89516]/40 bg-[#fdf8ed] px-4 py-3 text-xs font-semibold leading-5 text-[#7a5608]">
            이 광고는 현재 비노출 상태이거나 노출 기간이 만료되어 일반 방문자에게는 표시되지 않습니다.
          </div>
        ) : null}

        {/* 상단 와이드 배너 이미지 */}
        {slide.banner_image_url ? (
          <div className="overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.05)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slide.banner_image_url}
              alt={slide.title}
              className="aspect-[10/3] w-full object-cover"
            />
          </div>
        ) : null}

        {/* 제목 및 본문 설명 카드 */}
        <article className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-bold text-[#092044]">
              {cleanBadge}
            </span>
            {!slide.is_placeholder ? (
              <span className="text-[11px] font-medium text-[#64748b]">
                노출 기간 {formatDateDot(slide.starts_at)} ~ {formatDateDot(slide.expires_at)}
              </span>
            ) : null}
          </div>

          <h1 className="mt-3 break-keep text-xl font-extrabold leading-snug text-[#092044]">
            {slide.title}
          </h1>

          {slide.subtitle ? (
            <p className="mt-1.5 break-keep text-sm font-medium leading-6 text-[#5c6d7e]">
              {slide.subtitle}
            </p>
          ) : null}

          {slide.body ? (
            <div className="mt-4 border-t border-[#e8eef3] pt-4 text-sm leading-7 whitespace-pre-wrap text-[#1e293b]">
              {slide.body}
            </div>
          ) : null}
        </article>

        {/* 상세 첨부 이미지 갤러리 */}
        {slide.detail_image_urls.length > 0 ? (
          <section className="space-y-3" aria-label="상세 안내 이미지">
            {slide.detail_image_urls.map((imgUrl, index) => (
              <div
                key={`${imgUrl}-${index}`}
                className="overflow-hidden rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imgUrl}
                  alt={`${slide.title} 상세 이미지 ${index + 1}`}
                  loading={index === 0 ? "eager" : "lazy"}
                  className="block h-auto w-full"
                />
              </div>
            ))}
          </section>
        ) : null}

        {/* 문의 및 연결 버튼 카드 */}
        {hasContactInfo ? (
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              문의 및 안내
            </p>

            {slide.contact_name ? (
              <p className="mt-2 text-base font-extrabold text-[#122033]">{slide.contact_name}</p>
            ) : null}

            <div className="mt-4 space-y-2.5">
              {slide.contact_phone ? (
                <a
                  href={`tel:${slide.contact_phone.replace(/\D/g, "")}`}
                  className="flex h-12 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white transition active:bg-[#123163]"
                >
                  전화 문의 · {formatPhone(slide.contact_phone)}
                </a>
              ) : null}

              {slide.cta_url ? (
                <a
                  href={slide.cta_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-12 w-full items-center justify-center rounded-xl border border-[#092044] bg-white text-sm font-extrabold text-[#092044] transition active:bg-slate-50"
                >
                  {slide.cta_label || "상세 페이지 이동"}
                </a>
              ) : slide.is_placeholder && canEdit ? (
                <Link
                  href="/ads/manage"
                  prefetch
                  className="flex h-12 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white transition active:bg-[#123163]"
                >
                  관리자 광고 배너 등록하기
                </Link>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
