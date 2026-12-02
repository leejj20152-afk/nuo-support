"use client";

import { useState, useTransition } from "react";
import {
  createPartnerEditLink,
  deletePartnerEditLink,
  regeneratePartnerEditLink,
  revokePartnerEditLink,
  updatePartnerEditPeriod,
} from "@/app/actions/partner-ads";
import { Field, Notice, inputClass } from "@/components/ui";
import {
  AD_DURATION_MONTHS_LIST,
  AD_MARKET_CATEGORIES,
  AD_PLACEMENTS,
  type AdPlacement,
} from "@/lib/ads-constants";
import { formatDateDot } from "@/lib/format";
import { getKstParts } from "@/lib/kst";
import { partnerAccessStatus, placementSlotLabel } from "@/lib/partner-link-status";
import type { AdDurationMonths, AdMarketCategory, AdPartnerLink } from "@/lib/types";

function kstDateInput(iso: string) {
  const parts = getKstParts(iso);
  if (!parts) return "";
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

const STATUS_LABEL = {
  active: "게재 중",
  pending: "시작 전",
  expired: "만료",
  disabled: "차단",
} as const;

export function PartnerLinkPanel({
  links,
  defaultStartDate,
  nowMs,
}: {
  links: AdPartnerLink[];
  defaultStartDate: string;
  nowMs: number;
}) {
  const [partnerName, setPartnerName] = useState("");
  const [placement, setPlacement] = useState<AdPlacement>("home");
  const [slotOrder, setSlotOrder] = useState(1);
  const [category, setCategory] = useState<AdMarketCategory>("기타");
  const [durationMonths, setDurationMonths] = useState<AdDurationMonths>(1);
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const slotMax = placement === "market" ? 12 : 4;

  async function copyPath(id: string, token: string) {
    const path = `${window.location.origin}/ads/partner/${token}`;
    try {
      await navigator.clipboard.writeText(path);
      setCopiedId(id);
    } catch {
      setFeedback({ tone: "danger", text: "링크를 복사하지 못했습니다. 주소창에서 직접 복사해 주세요." });
    }
  }

  return (
    <section className="space-y-4 px-4 pt-2">
      <div className="rounded-2xl border border-[#e3eaf0] bg-white p-4">
        <h2 className="border-l-2 border-[#c89516] pl-2 text-sm font-extrabold text-[#092044]">제휴사 전용 편집 링크</h2>
        <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
          제휴사는 가입 없이 발급된 링크로 배정된 배너의 이미지·문구·링크만 수정합니다. 다른 슬롯, 다른 제휴사, 관리자 화면에는 들어갈 수 없습니다. 기간은 1~6개월이며, 만료되면 수정이 막히고 배너도 내려갑니다.
        </p>

        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setFeedback(null);
            startTransition(async () => {
              const result = await createPartnerEditLink({
                partnerName,
                placement,
                slotOrder,
                category,
                durationMonths,
                startDate,
              });
              if (!result.ok) {
                setFeedback({ tone: "danger", text: result.message });
                return;
              }
              const path = `${window.location.origin}${result.path}`;
              try {
                await navigator.clipboard.writeText(path);
              } catch {
                // 복사 실패해도 목록에서 다시 복사할 수 있습니다.
              }
              setPartnerName("");
              setFeedback({ tone: "ok", text: "편집 링크를 만들었고 클립보드에 복사했습니다." });
            });
          }}
        >
          <Field label="제휴사명">
            <input value={partnerName} onChange={(event) => setPartnerName(event.target.value)} maxLength={60} className={inputClass} />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            {AD_PLACEMENTS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setPlacement(item.value);
                  setSlotOrder(1);
                }}
                className={`h-10 rounded-xl border text-xs font-extrabold ${
                  placement === item.value
                    ? "border-[#092044] bg-[#092044] text-white"
                    : "border-[#dfe6ee] bg-[#f8fafc] text-[#475569]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="슬롯">
              <select
                value={slotOrder}
                onChange={(event) => setSlotOrder(Number(event.target.value))}
                className={inputClass}
              >
                {Array.from({ length: slotMax }, (_, index) => index + 1).map((num) => (
                  <option key={num} value={num}>
                    {placementSlotLabel(placement, num)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="기간">
              <select
                value={durationMonths}
                onChange={(event) => setDurationMonths(Number(event.target.value) as AdDurationMonths)}
                className={inputClass}
              >
                {AD_DURATION_MONTHS_LIST.map((months) => (
                  <option key={months} value={months}>
                    {months}개월
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="카테고리">
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as AdMarketCategory)}
              className={inputClass}
            >
              {AD_MARKET_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </Field>
          <Field label="시작일" hint="종료일은 시작일부터 선택한 개월 수입니다.">
            <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={inputClass} />
          </Field>
          {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}
          <button
            type="submit"
            disabled={pending}
            className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#c89516] text-sm font-extrabold text-[#092044] disabled:opacity-50"
          >
            {pending ? "발급 중..." : "전용 편집 링크 만들기"}
          </button>
        </form>
      </div>

      <div className="space-y-3">
        {links.length === 0 ? <Notice>발급된 제휴 편집 링크가 없습니다.</Notice> : null}
        {links.map((link) => (
          <PartnerLinkCard
            key={link.id}
            link={link}
            nowMs={nowMs}
            copied={copiedId === link.id}
            pending={pending}
            onCopy={() => copyPath(link.id, link.token)}
            onFeedback={setFeedback}
            startTransition={startTransition}
          />
        ))}
      </div>
    </section>
  );
}

function PartnerLinkCard({
  link,
  nowMs,
  copied,
  pending,
  onCopy,
  onFeedback,
  startTransition,
}: {
  link: AdPartnerLink;
  nowMs: number;
  copied: boolean;
  pending: boolean;
  onCopy: () => void;
  onFeedback: (feedback: { tone: "ok" | "danger"; text: string }) => void;
  startTransition: (callback: () => void) => void;
}) {
  const status = partnerAccessStatus(link, nowMs);
  const [startDate, setStartDate] = useState(kstDateInput(link.starts_at));
  const [months, setMonths] = useState<AdDurationMonths>(link.duration_months);

  return (
    <article className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold text-[#092044]">{link.partner_name}</h3>
          <p className="mt-1 text-xs text-[#5c6d7e]">
            {placementSlotLabel(link.placement, link.slot_order)} · {link.category}
          </p>
          <p className="mt-1 text-xs font-bold text-[#122033]">
            {formatDateDot(link.starts_at)} ~ {formatDateDot(link.expires_at)} · {STATUS_LABEL[status]}
            {link.content_published ? " · 내용 등록됨" : " · 내용 대기"}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCopy} className="h-10 rounded-xl bg-[#092044] text-xs font-bold text-white">
          {copied ? "복사됨" : "편집 링크 복사"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              const result = await regeneratePartnerEditLink(link.id);
              if (!result.ok) {
                onFeedback({ tone: "danger", text: result.message });
                return;
              }
              try {
                await navigator.clipboard.writeText(`${window.location.origin}${result.path}`);
              } catch {
                // 목록 갱신 후 다시 복사할 수 있습니다.
              }
              onFeedback({ tone: "ok", text: "이전 링크는 막았고, 새 링크를 복사했습니다." });
            });
          }}
          className="h-10 rounded-xl border border-[#dfe6ee] text-xs font-bold text-[#092044] disabled:opacity-50"
        >
          링크 재발급
        </button>
      </div>
      <div className="grid grid-cols-[1fr_92px_auto] gap-2">
        <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={inputClass} />
        <select
          value={months}
          onChange={(event) => setMonths(Number(event.target.value) as AdDurationMonths)}
          className={inputClass}
        >
          {AD_DURATION_MONTHS_LIST.map((item) => (
            <option key={item} value={item}>
              {item}개월
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              const result = await updatePartnerEditPeriod({
                id: link.id,
                durationMonths: months,
                startDate,
              });
              onFeedback(
                result.ok
                  ? { tone: "ok", text: "게재 기간을 저장했습니다. 이 기간에만 수정과 노출이 됩니다." }
                  : { tone: "danger", text: result.message },
              );
            });
          }}
          className="h-12 rounded-xl bg-[#c89516] px-3 text-xs font-extrabold text-[#092044] disabled:opacity-50"
        >
          기간 저장
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={pending || status === "disabled"}
          onClick={() => {
            if (!window.confirm("이 제휴사의 편집 접근을 막고 배너를 내릴까요?")) return;
            startTransition(async () => {
              const result = await revokePartnerEditLink(link.id);
              onFeedback(result.ok ? { tone: "ok", text: "편집 링크를 차단하고 배너를 내렸습니다." } : { tone: "danger", text: result.message });
            });
          }}
          className="h-10 rounded-xl border border-[#dfe6ee] text-xs font-bold text-[#475569] disabled:opacity-50"
        >
          접근 차단
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!window.confirm("편집 링크와 배정된 배너를 삭제할까요?")) return;
            startTransition(async () => {
              const result = await deletePartnerEditLink(link.id);
              onFeedback(result.ok ? { tone: "ok", text: "제휴 링크와 배너를 삭제했습니다." } : { tone: "danger", text: result.message });
            });
          }}
          className="h-10 rounded-xl border border-red-200 text-xs font-bold text-red-700 disabled:opacity-50"
        >
          삭제
        </button>
      </div>
    </article>
  );
}
