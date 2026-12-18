"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createDirectTradeInquiry,
  deleteDirectTradeInquiry,
} from "@/app/actions/direct-trade";
import { Modal, Notice, inputClass } from "@/components/ui";
import type {
  DirectTradeDetail,
  DirectTradeInquiry,
} from "@/lib/direct-trade";
import { formatDateTime, formatPhone, formatWon } from "@/lib/format";
import type { MemberStatus } from "@/lib/types";

export function DirectTradeInquiryPanel({
  post,
  inquiries,
  isLoggedIn,
  approved,
  memberStatus,
  isSeller,
  isAdmin,
}: {
  post: DirectTradeDetail;
  inquiries: DirectTradeInquiry[];
  isLoggedIn: boolean;
  approved: boolean;
  memberStatus: MemberStatus | null;
  isSeller: boolean;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [offerDigits, setOfferDigits] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successModal, setSuccessModal] = useState(false);
  const [pendingSubmit, startSubmitTransition] = useTransition();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const isSold = post.status === "sold";
  const sellerCleanPhone = post.sellerPhone ? post.sellerPhone.replace(/\D/g, "") : "";
  const smsPrefill = encodeURIComponent(`[누오서포트 직거래] '${post.title}' 보고 문의드립니다.`);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingSubmit) return;
    setErrorMessage(null);

    const offerPrice = offerDigits ? Number(offerDigits) : null;
    startSubmitTransition(async () => {
      const result = await createDirectTradeInquiry({
        postId: post.id,
        message,
        offerPrice,
      });

      if (!result.ok) {
        setErrorMessage(result.message);
        return;
      }

      setMessage("");
      setOfferDigits("");
      setSuccessModal(true);
      router.refresh();
    });
  }

  async function handleDeleteInquiry(inquiryId: string) {
    if (pendingDeleteId) return;
    setPendingDeleteId(inquiryId);
    try {
      const res = await deleteDirectTradeInquiry({
        inquiryId,
        postId: post.id,
      });
      if (!res.ok) {
        setErrorMessage(res.message);
        return;
      }
      router.refresh();
    } finally {
      setPendingDeleteId(null);
    }
  }

  // 1. 판매자 본인(또는 관리자 본인 글 확인) — 받은 문의·거래 제안 목록
  if (isSeller) {
    return (
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            받은 문의 · 거래 제안
          </p>
          <span className="rounded-full border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#092044]">
            {inquiries.length}건
          </span>
        </div>

        {inquiries.length === 0 ? (
          <p className="mt-3 text-xs leading-5 text-[#5c6d7e]">
            아직 도착한 문의·거래 제안이 없습니다. 승인 회원이 문의를 남기면 이곳에서 연락처와 함께 확인할 수 있습니다.
          </p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {inquiries.map((inq) => {
              const cleanPhone = inq.buyerPhone ? inq.buyerPhone.replace(/\D/g, "") : "";
              return (
                <li
                  key={inq.id}
                  className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-[#092044]">
                          {inq.buyerLabel}
                        </span>
                        {inq.offerPrice !== null ? (
                          <span className="rounded-md border border-[#c89516]/45 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-extrabold text-[#946c0a]">
                            {inq.offerPrice === 0
                              ? "나눔 희망"
                              : `제안 ${formatWon(inq.offerPrice)}원`}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#64748b]">
                        {formatDateTime(inq.createdAt)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={pendingDeleteId === inq.id}
                      onClick={() => handleDeleteInquiry(inq.id)}
                      className="text-[11px] font-bold text-[#64748b] hover:text-[#b42318] disabled:opacity-50"
                    >
                      삭제
                    </button>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap break-keep text-sm leading-6 text-[#122033]">
                    {inq.message}
                  </p>

                  {cleanPhone ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#e5ebf1] pt-2.5">
                      <a
                        href={`tel:${cleanPhone}`}
                        className="flex h-9 items-center justify-center rounded-lg bg-[#092044] text-xs font-extrabold text-white active:bg-[#123163]"
                      >
                        전화 · {formatPhone(cleanPhone)}
                      </a>
                      <a
                        href={`sms:${cleanPhone}`}
                        className="flex h-9 items-center justify-center rounded-lg border border-[#092044] bg-white text-xs font-extrabold text-[#092044] active:bg-slate-50"
                      >
                        문자 답장하기
                      </a>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  // 2. 비로그인 방문자 보호
  if (!isLoggedIn) {
    return (
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          문의 · 거래 제안
        </p>
        <p className="mt-2 break-keep text-sm leading-6 text-[#5c6d7e]">
          판매자 연락 및 문의·거래 제안은 <strong className="font-extrabold text-[#092044]">로그인한 승인 회원</strong>만 이용할 수 있습니다.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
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
      </section>
    );
  }

  // 3. 미승인 회원 보호
  if (!approved) {
    return (
      <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          문의 · 거래 제안 권한 안내
        </p>
        <p className="mt-2 break-keep text-sm leading-6 text-[#5c6d7e]">
          {memberStatus === "rejected"
            ? "가입 신청이 거절된 계정입니다. 승인된 회원만 직거래 문의·연락이 가능합니다."
            : "현재 가입 승인 대기 중입니다. 관리자 승인 완료 후 판매자 문의·연락 기능을 이용할 수 있습니다."}
        </p>
      </section>
    );
  }

  // 4. 승인 완료 회원 (구매 희망자 / 관리자)
  return (
    <>
      <section className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
        <div className="flex items-center justify-between gap-2">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            문의 · 거래 제안
          </p>
          <span className="text-[11px] font-semibold text-[#64748b]">
            판매자와 1:1 비공개 전달
          </span>
        </div>

        {errorMessage ? <Notice tone="danger">{errorMessage}</Notice> : null}

        {isSold ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-semibold text-slate-600">
            거래가 완료된 물품으로 새 문의·연락이 마감되었습니다.
          </div>
        ) : (
          <>
            {sellerCleanPhone ? (
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`sms:${sellerCleanPhone}?body=${smsPrefill}`}
                  className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-xs font-extrabold text-white shadow-[0_2px_8px_rgba(9,32,68,0.14)] active:bg-[#123163]"
                >
                  문자로 바로 문의
                </a>
                <a
                  href={`tel:${sellerCleanPhone}`}
                  className="flex h-11 items-center justify-center rounded-xl border border-[#092044] bg-white text-xs font-extrabold text-[#092044] active:bg-slate-50"
                >
                  전화 문의 · {formatPhone(sellerCleanPhone)}
                </a>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-3 border-t border-[#eef2f6] pt-3.5">
              <p className="text-xs font-bold text-[#092044]">
                거래 제안 · 문의 메시지 남기기
              </p>

              {!post.isFree ? (
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={offerDigits ? formatWon(Number(offerDigits)) : ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                      setOfferDigits(digits.replace(/^0+/, ""));
                    }}
                    placeholder="희망 제안 가격 (선택 입력)"
                    aria-label="희망 제안 가격"
                    className={`${inputClass} h-11 pr-9 text-right text-sm font-bold tabular-nums`}
                  />
                  <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-xs font-bold text-[#5c6d7e]">
                    원
                  </span>
                </div>
              ) : null}

              <textarea
                required
                rows={3}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="구매 의사, 희망 거래 일정·방식 등 문의 내용을 입력해 주세요. (판매자에게만 회원님의 상호·연락처와 함께 전달됩니다.)"
                className="w-full resize-none rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3.5 py-2.5 text-sm leading-6 text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:bg-white"
              />

              <button
                type="submit"
                disabled={pendingSubmit}
                className="flex h-11 w-full items-center justify-center rounded-xl border border-[#c89516] bg-[#fdf8ed] text-sm font-extrabold text-[#092044] transition active:bg-[#f8edd4] disabled:opacity-50"
              >
                {pendingSubmit ? "전달 중..." : "판매자에게 문의·거래 제안 보내기"}
              </button>
            </form>
          </>
        )}

        {inquiries.length > 0 ? (
          <div className="space-y-2 border-t border-[#eef2f6] pt-3.5">
            <p className="text-xs font-extrabold text-[#092044]">
              {isAdmin ? `등록된 문의 내역 (${inquiries.length}건)` : "내가 남긴 문의·제안"}
            </p>
            <ul className="space-y-2">
              {inquiries.map((inq) => (
                <li
                  key={inq.id}
                  className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3.5 py-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-[#092044]">
                        {inq.buyerLabel}
                      </span>
                      {inq.offerPrice !== null ? (
                        <span className="rounded border border-[#c89516]/45 bg-[#fdf8ed] px-1.5 py-0.5 text-[10.5px] font-extrabold text-[#946c0a]">
                          제안 {formatWon(inq.offerPrice)}원
                        </span>
                      ) : null}
                      <span className="text-[10.5px] text-[#64748b]">
                        {formatDateTime(inq.createdAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={pendingDeleteId === inq.id}
                      onClick={() => handleDeleteInquiry(inq.id)}
                      className="text-[11px] font-bold text-[#64748b] hover:text-[#b42318] disabled:opacity-50"
                    >
                      취소·삭제
                    </button>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap break-keep text-xs leading-5 text-[#1e293b]">
                    {inq.message}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {successModal ? (
        <Modal
          title="문의·거래 제안 전달 완료"
          body="판매자에게 문의 내용과 연락처가 비공개로 전달되었습니다. 판매자가 확인 후 전화 또는 문자로 연락드릴 수 있습니다."
          actionLabel="확인"
          onClose={() => setSuccessModal(false)}
        />
      ) : null}
    </>
  );
}
