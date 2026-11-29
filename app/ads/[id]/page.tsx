import Link from "next/link";
import { notFound } from "next/navigation";
import { SetupGuide } from "@/components/setup-guide";
import { getAdSlideDetail } from "@/lib/ads";
import { formatDateDot, formatPhone } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "제휴·광고 안내" };

export default async function AdDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;

  const detail = await getAdSlideDetail(id, {
    userId: session.user?.id ?? null,
    isAdmin: Boolean(session.profile?.is_admin),
  });

  if (!detail.slide) notFound();
  const { slide, canEdit, isExpired } = detail;

  const hasContactInfo = Boolean(
    slide.contact_name.trim() || slide.contact_phone.trim() || slide.cta_url || (slide.is_placeholder && canEdit),
  );

  return (
    <div className="min-h-full bg-[#07111f] pb-8 text-slate-100">
      {/* 상단 네비게이션 바 */}
      <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#081527]/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            prefetch
            className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-slate-200 ring-1 ring-inset ring-white/10 active:bg-white/10"
          >
            <span aria-hidden="true">‹</span> 홈으로
          </Link>

          {canEdit ? (
            <Link
              href={slide.is_placeholder ? "/ads/manage" : `/ads/manage?edit=${slide.id}`}
              prefetch
              className="inline-flex items-center rounded-full bg-sky-400/15 px-3 py-1.5 text-xs font-bold text-sky-300 ring-1 ring-inset ring-sky-400/30 active:bg-sky-400/25"
            >
              {slide.is_placeholder ? "새 배너 등록" : "이 광고 수정"}
            </Link>
          ) : null}
        </div>
      </header>

      <div className="space-y-4 px-4 pt-4">
        {isExpired ? (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs font-semibold leading-5 text-amber-200">
            이 광고는 현재 비활성 상태이거나 노출 기간이 만료되어 일반 방문자에게는 숨김 처리되어 있습니다.
          </div>
        ) : null}

        {/* 상단 와이드 배너 이미지 */}
        {slide.banner_image_url ? (
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-[#0b1b33] shadow-[0_14px_34px_rgba(2,8,20,0.5)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={slide.banner_image_url}
              alt={slide.title}
              className="aspect-[10/3] w-full object-cover"
            />
          </div>
        ) : null}

        {/* 헤더 & 본문 설명 카드 */}
        <article className="rounded-3xl border border-white/[0.09] bg-gradient-to-b from-[#102341] to-[#0a172b] p-5 shadow-[0_14px_34px_rgba(2,8,20,0.45)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full bg-sky-400/15 px-2.5 py-0.5 text-[10px] font-extrabold tracking-[0.12em] text-sky-300 ring-1 ring-inset ring-sky-300/25">
              {slide.badge}
            </span>
            {!slide.is_placeholder ? (
              <span className="text-[11px] font-medium text-slate-400">
                노출 기간 {formatDateDot(slide.starts_at)} ~ {formatDateDot(slide.expires_at)}
              </span>
            ) : null}
          </div>

          <h1 className="mt-3 break-keep text-xl font-extrabold leading-snug text-white">
            {slide.title}
          </h1>

          {slide.subtitle ? (
            <p className="mt-1.5 break-keep text-sm font-medium leading-6 text-sky-200/85">
              {slide.subtitle}
            </p>
          ) : null}

          {slide.body ? (
            <div className="mt-4 border-t border-white/[0.08] pt-4 text-sm leading-7 whitespace-pre-wrap text-slate-200">
              {slide.body}
            </div>
          ) : null}
        </article>

        {/* 상세 첨부 이미지 갤러리 (가로 최대 1200px 최적화 이미지) */}
        {slide.detail_image_urls.length > 0 ? (
          <section className="space-y-3" aria-label="상세 안내 이미지">
            {slide.detail_image_urls.map((imgUrl, index) => (
              <div
                key={`${imgUrl}-${index}`}
                className="overflow-hidden rounded-3xl border border-white/10 bg-[#0a172b] shadow-[0_12px_30px_rgba(2,8,20,0.45)]"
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

        {/* 문의 및 CTA 영역 */}
        {hasContactInfo ? (
          <section className="rounded-3xl border border-white/10 bg-[#0d1f3a] p-5 shadow-[0_12px_30px_rgba(2,8,20,0.45)]">
            <p className="text-[11px] font-extrabold tracking-[0.14em] text-amber-300">
              CONTACT &amp; INQUIRY
            </p>

            {slide.contact_name ? (
              <p className="mt-1.5 text-base font-extrabold text-white">{slide.contact_name}</p>
            ) : null}

            <div className="mt-4 space-y-2.5">
              {slide.contact_phone ? (
                <a
                  href={`tel:${slide.contact_phone.replace(/\D/g, "")}`}
                  className="flex h-12 w-full items-center justify-center rounded-2xl bg-white text-sm font-extrabold text-[#081527] transition active:bg-slate-200"
                >
                  전화 문의 · {formatPhone(slide.contact_phone)}
                </a>
              ) : null}

              {slide.cta_url ? (
                <a
                  href={slide.cta_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-12 w-full items-center justify-center rounded-2xl bg-sky-500 text-sm font-extrabold text-slate-950 transition active:bg-sky-400"
                >
                  {slide.cta_label || "상세 페이지 이동"}
                </a>
              ) : slide.is_placeholder && canEdit ? (
                <Link
                  href="/ads/manage"
                  prefetch
                  className="flex h-12 w-full items-center justify-center rounded-2xl bg-sky-500 text-sm font-extrabold text-slate-950 transition active:bg-sky-400"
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
