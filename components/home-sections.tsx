import type { ReactNode } from "react";

/**
 * 상단 슬라이드 광고 배너 아래 본문 영역 (추후 콘텐츠 삽입용 화이트 빈 컨테이너)
 * 영문 뱃지나 더미 데이터 없이 단정한 화이트·연회색 테두리 영역만 비워 둡니다.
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
    <div className="space-y-3.5">
      {/* 상단 2열 빈 카드 영역 */}
      <section data-home-slot="body-slot-1" aria-label="홈 상단 보조 영역">
        {slotOne ?? (
          <div className="grid grid-cols-2 gap-3">
            <div className="min-h-[104px] rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_1px_4px_rgba(9,32,68,0.03)]" />
            <div className="min-h-[104px] rounded-2xl border border-[#e3eaf0] bg-white shadow-[0_1px_4px_rgba(9,32,68,0.03)]" />
          </div>
        )}
      </section>

      {/* 중앙 메인 빈 카드 영역 */}
      <section
        data-home-slot="body-slot-2"
        aria-label="홈 메인 본문 영역"
        className="min-h-[168px] rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
      >
        {slotTwo ?? null}
      </section>

      {/* 하단 확장 빈 카드 영역 */}
      <section
        data-home-slot="body-slot-3"
        aria-label="홈 하단 보조 영역"
        className="min-h-[132px] rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
      >
        {slotThree ?? null}
      </section>
    </div>
  );
}
