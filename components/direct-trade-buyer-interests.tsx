import { DirectTradeSellerAvatar } from "@/components/direct-trade-seller-avatar";
import type { DirectTradeInterestItem } from "@/lib/direct-trade-interests";
import { formatInterestDateTime, formatPhone } from "@/lib/format";

export function DirectTradeBuyerInterests({
  items,
}: {
  items: DirectTradeInterestItem[];
}) {
  return (
    <section
      id="buyer-interests"
      className="scroll-mt-20 space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
    >
      <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
        구매희망자 목록 ({items.length}명)
      </p>

      {items.length === 0 ? (
        <p className="rounded-xl border border-[#eef2f6] bg-[#f8fafc] px-3.5 py-4 text-center text-sm font-semibold text-[#5c6d7e]">
          아직 구매희망 신청자가 없습니다.
        </p>
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const cleanPhone = item.phone.replace(/\D/g, "");
            return (
              <li
                key={item.id}
                className="rounded-xl border border-[#e8eef3] bg-[#f8fafc] p-3"
              >
                <div className="flex items-start gap-2.5">
                  <DirectTradeSellerAvatar
                    sellerId={item.buyerId}
                    label={item.buyerLabel}
                    hasLogo={item.buyerHasLogo}
                    compact
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-extrabold text-[#092044]">
                        {item.sequence} · {item.buyerLabel}
                      </p>
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#64748b]">
                        {formatInterestDateTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-[#5c6d7e]">
                      {item.buyerRegion || "활동 지역 미등록"}
                    </p>
                    {item.note ? (
                      <p className="mt-1.5 break-keep text-[12px] leading-5 text-[#334155]">
                        {item.note}
                      </p>
                    ) : null}
                    {cleanPhone ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[12px] font-bold tabular-nums text-[#092044]">
                          {formatPhone(cleanPhone)}
                        </span>
                        <a
                          href={`tel:${cleanPhone}`}
                          className="inline-flex h-8 items-center rounded-lg bg-[#092044] px-2.5 text-[11px] font-extrabold text-white"
                        >
                          전화
                        </a>
                        <a
                          href={`sms:${cleanPhone}`}
                          className="inline-flex h-8 items-center rounded-lg border border-[#092044] bg-white px-2.5 text-[11px] font-extrabold text-[#092044]"
                        >
                          문자
                        </a>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-[#64748b]">등록된 연락처가 없습니다.</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
