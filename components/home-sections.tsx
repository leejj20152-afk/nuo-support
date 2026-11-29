import type { ReactNode } from "react";

type SectionCardProps = {
  slotId: string;
  badge: string;
  tag?: string;
  children?: ReactNode;
};

export function HomeDarkSectionCard({ slotId, badge, tag, children }: SectionCardProps) {
  return (
    <section
      data-home-slot={slotId}
      className="rounded-3xl border border-white/[0.08] bg-gradient-to-b from-[#0f213c] to-[#0a172b] p-4 shadow-[0_12px_30px_rgba(2,8,20,0.42)]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/10 px-2.5 py-1 text-[10px] font-extrabold tracking-[0.14em] text-sky-300 ring-1 ring-inset ring-sky-400/20">
          <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden="true" />
          {badge}
        </span>
        {tag ? (
          <span className="rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-400 ring-1 ring-inset ring-white/[0.08]">
            {tag}
          </span>
        ) : null}
      </div>

      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/**
 * 상단 슬라이드 광고 배너 아래 본문 영역 (추후 콘텐츠 삽입용 빈 슬롯 컨테이너)
 * 내부 실제 데이터·리스트를 채우지 않고, 다크/네이비 카드 위계와 여백만 유지합니다.
 */
export function HomeEmptyBodySlots({
  slotOne,
  slotTwo,
  slotThree,
}: {
  slotOne?: ReactNode;
  slotTwo?: ReactNode;
  slotThree?: ReactNode;
}) {
  return (
    <div className="space-y-4">
      {/* 본문 빈 슬롯 01: 2열 서브 카드형 컨테이너 */}
      <HomeDarkSectionCard slotId="body-slot-1" badge="SECTION 01" tag="EMPTY SLOT">
        {slotOne ?? (
          <div className="grid grid-cols-2 gap-2.5">
            <div
              aria-hidden="true"
              className="min-h-[96px] rounded-2xl border border-dashed border-white/[0.10] bg-[#071223]/65"
            />
            <div
              aria-hidden="true"
              className="min-h-[96px] rounded-2xl border border-dashed border-white/[0.10] bg-[#071223]/65"
            />
          </div>
        )}
      </HomeDarkSectionCard>

      {/* 본문 빈 슬롯 02: 메인 콘텐츠 카드형 컨테이너 */}
      <HomeDarkSectionCard slotId="body-slot-2" badge="SECTION 02" tag="EMPTY SLOT">
        {slotTwo ?? (
          <div
            aria-hidden="true"
            className="min-h-[156px] rounded-2xl border border-dashed border-white/[0.10] bg-[#071223]/65"
          />
        )}
      </HomeDarkSectionCard>

      {/* 본문 빈 슬롯 03: 하단 확장 카드형 컨테이너 */}
      <HomeDarkSectionCard slotId="body-slot-3" badge="SECTION 03" tag="EMPTY SLOT">
        {slotThree ?? (
          <div
            aria-hidden="true"
            className="min-h-[124px] rounded-2xl border border-dashed border-white/[0.10] bg-[#071223]/65"
          />
        )}
      </HomeDarkSectionCard>
    </div>
  );
}
