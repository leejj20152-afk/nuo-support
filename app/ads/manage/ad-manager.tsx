"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteAdSlide, saveAdSlide } from "@/app/actions/ads";
import { Field, Notice, inputClass } from "@/components/ui";
import {
  AD_DURATION_MONTHS_LIST,
  AD_MARKET_CATEGORIES,
  AD_PLACEMENTS,
  MAX_AD_DETAIL_IMAGES,
  isAdPlacement,
  type AdPlacement,
} from "@/lib/ads-constants";
import { formatDateDot } from "@/lib/format";
import { formatKilobytes, optimizeAdImage } from "@/lib/image-optimizer";
import type { AdDurationMonths, AdMarketCategory, AdSlide } from "@/lib/types";

type Props = {
  slides: AdSlide[];
  activeHomeCount: number;
  isAdmin: boolean;
  permissionExpiresAt: string | null;
  initialEditId: string | null;
  initialPlacement?: string | null;
  nowMs: number;
};

export function AdManager({
  slides,
  isAdmin,
  permissionExpiresAt,
  initialEditId,
  initialPlacement = null,
  nowMs,
}: Props) {
  const router = useRouter();
  const initialSlide = initialEditId ? slides.find((item) => item.id === initialEditId) ?? null : null;
  const startingPlacement: AdPlacement = initialSlide
    ? initialSlide.placement
    : isAdPlacement(initialPlacement)
      ? initialPlacement
      : "home";

  const [editingId, setEditingId] = useState<string | null>(initialSlide?.id ?? null);
  const [category, setCategory] = useState<AdMarketCategory>(
    initialSlide?.category ?? "POS 및 주변기기",
  );
  const [listPlacement, setListPlacement] = useState<AdPlacement>(startingPlacement);
  const [placement, setPlacement] = useState<AdPlacement>(startingPlacement);
  const [slotOrder, setSlotOrder] = useState<number>(initialSlide?.slot_order ?? 1);
  const [durationMonths, setDurationMonths] = useState<AdDurationMonths>(
    initialSlide?.duration_months ?? 1,
  );
  const [resetPeriod, setResetPeriod] = useState(false);
  const [active, setActive] = useState<boolean>(initialSlide?.active ?? true);
  const [badge, setBadge] = useState(initialSlide?.badge ?? "POS 및 주변기기");
  const [title, setTitle] = useState(initialSlide?.title ?? "");
  const [subtitle, setSubtitle] = useState(initialSlide?.subtitle ?? "");
  const [bannerImageUrl, setBannerImageUrl] = useState(initialSlide?.banner_image_url ?? "");
  const [bannerInfo, setBannerInfo] = useState("");
  const [body, setBody] = useState(initialSlide?.body ?? "");
  const [detailImageUrls, setDetailImageUrls] = useState<string[]>(
    initialSlide?.detail_image_urls ?? [],
  );
  const [detailInfo, setDetailInfo] = useState("");
  const [ctaLabel, setCtaLabel] = useState(initialSlide?.cta_label ?? "상담·문의하기");
  const [ctaUrl, setCtaUrl] = useState(initialSlide?.cta_url ?? "");
  const [contactName, setContactName] = useState(initialSlide?.contact_name ?? "");
  const [contactPhone, setContactPhone] = useState(initialSlide?.contact_phone ?? "");

  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadingDetail, setUploadingDetail] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function loadSlideIntoForm(slide: AdSlide) {
    setEditingId(slide.id);
    setPlacement(slide.placement);
    setListPlacement(slide.placement);
    setCategory(slide.category);
    setSlotOrder(slide.slot_order);
    setDurationMonths(slide.duration_months);
    setResetPeriod(false);
    setActive(slide.active);
    setBadge(slide.badge);
    setTitle(slide.title);
    setSubtitle(slide.subtitle);
    setBannerImageUrl(slide.banner_image_url ?? "");
    setBannerInfo("");
    setBody(slide.body);
    setDetailImageUrls(slide.detail_image_urls);
    setDetailInfo("");
    setCtaLabel(slide.cta_label);
    setCtaUrl(slide.cta_url ?? "");
    setContactName(slide.contact_name);
    setContactPhone(slide.contact_phone);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetToNewForm() {
    setEditingId(null);
    setPlacement(listPlacement);
    setCategory("POS 및 주변기기");
    setSlotOrder(1);
    setDurationMonths(1);
    setResetPeriod(false);
    setActive(true);
    setBadge("POS 및 주변기기");
    setTitle("");
    setSubtitle("");
    setBannerImageUrl("");
    setBannerInfo("");
    setBody("");
    setDetailImageUrls([]);
    setDetailInfo("");
    setCtaLabel("상담·문의하기");
    setCtaUrl("");
    setContactName("");
    setContactPhone("");
    setFeedback(null);
  }

  async function uploadSingleFile(file: File, kind: "banner" | "detail") {
    const optimized = await optimizeAdImage(file, kind);
    if (!optimized.ok) {
      return { ok: false as const, message: optimized.message };
    }

    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("file", optimized.file);

    const response = await fetch("/api/ads/upload", {
      method: "POST",
      body: formData,
    });
    const json = (await response.json().catch(() => null)) as
      | { ok: true; url: string; bytes: number }
      | { ok: false; message?: string }
      | null;

    if (!response.ok || !json || !json.ok) {
      return {
        ok: false as const,
        message: (json && !json.ok && json.message) || "이미지 업로드에 실패했습니다.",
      };
    }

    return {
      ok: true as const,
      url: json.url,
      width: optimized.width,
      height: optimized.height,
      bytes: json.bytes,
    };
  }

  async function handleBannerSelect(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    setFeedback(null);
    setUploadingBanner(true);
    try {
      const uploaded = await uploadSingleFile(file, "banner");
      if (!uploaded.ok) {
        setFeedback({ tone: "danger", text: uploaded.message });
        return;
      }
      setBannerImageUrl(uploaded.url);
      setBannerInfo(
        `자동 최적화 완료 · ${uploaded.width}×${uploaded.height}px · ${formatKilobytes(uploaded.bytes)}`,
      );
    } finally {
      setUploadingBanner(false);
    }
  }

  async function handleDetailSelect(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_AD_DETAIL_IMAGES - detailImageUrls.length;
    if (remaining <= 0) {
      setFeedback({
        tone: "danger",
        text: `상세 이미지는 최대 ${MAX_AD_DETAIL_IMAGES}장까지 첨부할 수 있습니다.`,
      });
      return;
    }

    const picked = Array.from(fileList).slice(0, remaining);
    setFeedback(null);
    setUploadingDetail(true);
    try {
      const addedUrls: string[] = [];
      const summaries: string[] = [];
      for (const file of picked) {
        const uploaded = await uploadSingleFile(file, "detail");
        if (!uploaded.ok) {
          setFeedback({ tone: "danger", text: uploaded.message });
          break;
        }
        addedUrls.push(uploaded.url);
        summaries.push(`${uploaded.width}×${uploaded.height}px(${formatKilobytes(uploaded.bytes)})`);
      }
      if (addedUrls.length > 0) {
        setDetailImageUrls((prev) => [...prev, ...addedUrls].slice(0, MAX_AD_DETAIL_IMAGES));
        setDetailInfo(`자동 최적화 완료: ${summaries.join(", ")}`);
      }
    } finally {
      setUploadingDetail(false);
    }
  }

  function liveCount(target: AdPlacement) {
    return slides.filter((slide) => {
      if (slide.placement !== target || !slide.active) return false;
      return Date.parse(slide.starts_at) <= nowMs && Date.parse(slide.expires_at) > nowMs;
    }).length;
  }

  const visibleSlides = slides
    .filter((slide) => slide.placement === listPlacement)
    .sort((a, b) => a.slot_order - b.slot_order || Date.parse(b.updated_at) - Date.parse(a.updated_at));

  return (
    <div className="space-y-4 px-4 pt-4">
      {/* 현재 슬롯 현황 배너 */}
      <div className="flex items-center justify-between rounded-2xl border border-[#e3eaf0] bg-white px-4 py-3.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
        <div>
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            위치별 배너 노출
          </p>
          <p className="mt-1 text-sm font-extrabold text-[#122033]">
            홈 {liveCount("home")}/4 · 마켓 {liveCount("market")} · 내 의뢰 {liveCount("jobs")}/4
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href="/market"
            prefetch
            className="rounded-xl border border-[#c89516]/45 bg-[#fdf8ed] px-3 py-2 text-xs font-bold text-[#092044]"
          >
            마켓 보기
          </Link>
          {editingId ? (
            <button
              type="button"
              onClick={resetToNewForm}
              className="rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3 py-2 text-xs font-bold text-[#092044]"
            >
              + 새 배너
            </button>
          ) : null}
        </div>
      </div>

      {/* 광고 등록/수정 폼 */}
      <form
        className="space-y-4 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]"
        onSubmit={(event) => {
          event.preventDefault();
          setFeedback(null);
          startTransition(async () => {
            const result = await saveAdSlide({
              id: editingId ?? undefined,
              placement,
              slotOrder,
              category,
              badge,
              title,
              subtitle,
              bannerImageUrl,
              body,
              detailImageUrls,
              ctaLabel,
              ctaUrl,
              contactName,
              contactPhone,
              active,
              durationMonths,
              resetPeriod,
            });
            if (!result.ok) {
              setFeedback({ tone: "danger", text: result.message });
              return;
            }
            setFeedback({
              tone: "ok",
              text: editingId
                ? "선택한 위치의 배너를 수정했습니다. 다른 위치 배너는 그대로입니다."
                : "선택한 위치에 배너를 등록했습니다.",
            });
            if (!editingId) {
              resetToNewForm();
            }
            router.refresh();
          });
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink">
            {editingId ? "제휴 배너 · 랜딩페이지 수정" : "새 제휴 배너 · 랜딩페이지 등록"}
          </h2>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-navy">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="h-5 w-5 accent-navy"
            />
            노출 켜기
          </label>
        </div>

        <Field
          label="노출 위치"
          hint="홈 상단, 마켓, 내 의뢰 슬라이더는 서로 다른 배너로 저장됩니다."
        >
          <div className="grid grid-cols-3 gap-1.5">
            {AD_PLACEMENTS.map((item) => {
              const selected = placement === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => {
                    setPlacement(item.value);
                    setListPlacement(item.value);
                    setSlotOrder((current) => Math.min(item.maxSlot, Math.max(1, current)));
                  }}
                  className={`h-10 rounded-xl border px-2 text-xs font-extrabold ${
                    selected
                      ? "border-[#092044] bg-[#092044] text-white"
                      : "border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </Field>

        {/* 5가지 마켓 카테고리 선택 (필수) */}
        <Field
          label="마켓 카테고리 선택 (필수)"
          hint="마켓 화면 상단 카테고리 탭과 동일하게 분류되어 노출됩니다."
        >
          <div className="flex flex-wrap gap-1.5">
            {AD_MARKET_CATEGORIES.map((item) => {
              const selected = category === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setCategory(item);
                    if (!badge.trim() || (AD_MARKET_CATEGORIES as readonly string[]).includes(badge.trim()) || badge === "제휴 안내") {
                      setBadge(item);
                    }
                  }}
                  className={`h-10 rounded-xl border px-3 text-xs font-extrabold transition-colors ${
                    selected
                      ? "border-[#092044] bg-[#092044] text-white shadow-xs"
                      : "border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e] hover:border-[#cbd5e1] hover:text-[#092044]"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={placement === "market" ? "마켓 정렬 순서" : placement === "jobs" ? "내 의뢰 슬라이드 (1~4)" : "홈 슬라이드 순서 (1~4)"}>
            <select
              value={slotOrder}
              onChange={(event) => setSlotOrder(Number(event.target.value))}
              className={inputClass}
            >
              {Array.from({ length: placement === "market" ? 12 : 4 }, (_, index) => index + 1).map((num) => (
                <option key={num} value={num}>
                  {placement === "market" ? `${num}번 정렬` : `${num}번 슬롯`}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="노출 기간 (1~6개월)"
            hint={
              permissionExpiresAt
                ? `권한 만료일(${formatDateDot(permissionExpiresAt)}) 이내로 자동 제한됩니다.`
                : "만료일 경과 시 자동 숨김"
            }
          >
            <select
              value={durationMonths}
              onChange={(event) => setDurationMonths(Number(event.target.value) as AdDurationMonths)}
              className={inputClass}
            >
              {AD_DURATION_MONTHS_LIST.map((m) => (
                <option key={m} value={m}>
                  {m}개월 노출
                </option>
              ))}
            </select>
          </Field>
        </div>

        {editingId ? (
          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-paper px-3 py-2.5 text-xs font-semibold text-ink">
            <input
              type="checkbox"
              checked={resetPeriod}
              onChange={(event) => setResetPeriod(event.target.checked)}
              className="h-4 w-4 accent-navy"
            />
            오늘 기준으로 선택한 개월 수({durationMonths}개월)만큼 노출 기간 다시 시작
          </label>
        ) : null}

        <div className="grid grid-cols-1 gap-3">
          <Field label="상단 보조 라벨 (선택)" hint="비워두면 선택한 마켓 카테고리가 표시됩니다.">
            <input
              value={badge}
              onChange={(event) => setBadge(event.target.value)}
              maxLength={24}
              placeholder={category}
              className={inputClass}
            />
          </Field>

          <Field label="광고 제목 (필수)">
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={80}
              placeholder="예: 신형 안드로이드 키오스크 전국 설치 파트너 모집"
              className={inputClass}
            />
          </Field>

          <Field label="슬라이드 부제목 (선택)">
            <input
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              maxLength={140}
              placeholder="배너 하단에 한 줄로 노출될 요약 문구"
              className={inputClass}
            />
          </Field>
        </div>

        {/* 배너 이미지 첨부 */}
        <Field
          label="홍보 배너 이미지 첨부"
          hint="권장 1200×360px 와이드 비율 · JPG/PNG/WEBP · 업로드 시 약 200KB 이하로 자동 리사이즈·압축"
        >
          <div className="space-y-2.5">
            <label className="flex h-12 cursor-pointer items-center justify-center rounded-xl border border-dashed border-navy/40 bg-paper text-sm font-bold text-navy hover:bg-navy/5">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingBanner || pending}
                onChange={(event) => {
                  void handleBannerSelect(event.target.files);
                  event.currentTarget.value = "";
                }}
                className="sr-only"
              />
              {uploadingBanner ? "배너 리사이즈·업로드 중..." : "배너 이미지 파일 선택"}
            </label>

            {bannerInfo ? <p className="text-xs font-semibold text-ok">{bannerInfo}</p> : null}

            {bannerImageUrl ? (
              <div className="overflow-hidden rounded-2xl border border-line bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={bannerImageUrl}
                  alt="배너 미리보기"
                  className="aspect-[10/3] w-full object-cover"
                />
                <div className="flex items-center justify-between bg-white px-3 py-2">
                  <span className="truncate text-xs text-mute">배너 이미지 적용됨</span>
                  <button
                    type="button"
                    onClick={() => {
                      setBannerImageUrl("");
                      setBannerInfo("");
                    }}
                    className="text-xs font-bold text-danger"
                  >
                    제거
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </Field>

        {/* 랜딩페이지 본문 */}
        <Field label="세부 랜딩페이지 본문 설명">
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            maxLength={5000}
            placeholder="배너 클릭 시 이동하는 전용 랜딩페이지에 표시할 상세 설명을 입력해 주세요."
            className="w-full rounded-xl border border-line bg-white px-3 py-3 text-base text-ink outline-none focus:border-navy focus:ring-2 focus:ring-navy/20"
          />
        </Field>

        {/* 랜딩페이지 상세 이미지 첨부 */}
        <Field
          label={`랜딩페이지 상세 이미지 첨부 (${detailImageUrls.length}/${MAX_AD_DETAIL_IMAGES})`}
          hint={`가로 최대 1200px 기준 자동 리사이즈·압축 (장당 약 500KB~1MB 이하 지향, 최대 ${MAX_AD_DETAIL_IMAGES}장)`}
        >
          <div className="space-y-2.5">
            <label className="flex h-12 cursor-pointer items-center justify-center rounded-xl border border-dashed border-navy/40 bg-paper text-sm font-bold text-navy hover:bg-navy/5">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploadingDetail || pending || detailImageUrls.length >= MAX_AD_DETAIL_IMAGES}
                onChange={(event) => {
                  void handleDetailSelect(event.target.files);
                  event.currentTarget.value = "";
                }}
                className="sr-only"
              />
              {uploadingDetail
                ? "상세 이미지 압축·업로드 중..."
                : `상세 이미지 추가 (${detailImageUrls.length}/${MAX_AD_DETAIL_IMAGES})`}
            </label>

            {detailInfo ? <p className="text-xs font-semibold text-ok">{detailInfo}</p> : null}

            {detailImageUrls.length > 0 ? (
              <div className="space-y-2">
                {detailImageUrls.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="flex items-center gap-3 rounded-2xl border border-line bg-paper/60 p-2.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`상세 첨부 ${idx + 1}`}
                      className="h-14 w-20 shrink-0 rounded-xl border border-line object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-ink">
                      상세 이미지 #{idx + 1}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {idx > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailImageUrls((prev) => {
                              const copy = [...prev];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              return copy;
                            });
                          }}
                          className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-bold text-ink"
                        >
                          ↑
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          setDetailImageUrls((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
                        }
                        className="rounded-lg border border-danger/30 bg-white px-2 py-1 text-xs font-bold text-danger"
                      >
                        삭제
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </Field>

        {/* 문의 · 연결 버튼 정보 */}
        <div className="space-y-3 border-t border-[#e8eef3] pt-4">
          <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
            랜딩페이지 문의 · 연결 설정
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="담당자 / 업체명">
              <input
                value={contactName}
                onChange={(event) => setContactName(event.target.value)}
                maxLength={60}
                placeholder="예: 누오포스 총판팀"
                className={inputClass}
              />
            </Field>
            <Field label="문의 전화번호">
              <input
                value={contactPhone}
                onChange={(event) => setContactPhone(event.target.value)}
                maxLength={20}
                placeholder="01012345678"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <Field label="외부 연결 주소 (선택)" hint="홈페이지·오픈채팅·신청폼 주소 입력 시 버튼 노출">
              <input
                value={ctaUrl}
                onChange={(event) => setCtaUrl(event.target.value)}
                placeholder="https://example.com"
                className={inputClass}
              />
            </Field>
            <Field label="연결 버튼 문구">
              <input
                value={ctaLabel}
                onChange={(event) => setCtaLabel(event.target.value)}
                maxLength={30}
                placeholder="상담·문의하기"
                className={inputClass}
              />
            </Field>
          </div>
        </div>

        {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

        <button
          type="submit"
          disabled={pending || uploadingBanner || uploadingDetail}
          className="flex h-13 w-full items-center justify-center rounded-2xl bg-navy text-sm font-extrabold text-white disabled:opacity-50"
        >
          {pending ? "저장 중..." : editingId ? "제휴 배너 수정 저장" : "제휴 배너 등록"}
        </button>
      </form>

      {/* 등록된 광고 배너 목록 */}
      <section className="space-y-3">
        <h2 className="text-base font-extrabold text-ink">
          {isAdmin ? "등록된 배너" : "내가 등록한 배너"} · {AD_PLACEMENTS.find((item) => item.value === listPlacement)?.label} ({visibleSlides.length})
        </h2>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#dfe6ee] bg-white p-1 text-[11px] font-bold">
          {AD_PLACEMENTS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                setListPlacement(item.value);
                if (!editingId) setPlacement(item.value);
              }}
              className={`h-9 rounded-lg ${
                listPlacement === item.value ? "bg-[#092044] text-white" : "text-[#5c6d7e]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {visibleSlides.length === 0 ? (
          <Notice>이 위치에 등록된 배너가 없습니다.</Notice>
        ) : (
          visibleSlides.map((slide) => {
            const expired = Date.parse(slide.expires_at) <= nowMs;
            const live = slide.active && !expired && Date.parse(slide.starts_at) <= nowMs;

            return (
              <article
                key={slide.id}
                className="space-y-3 rounded-3xl border border-line bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-2.5 py-0.5 text-[11px] font-extrabold text-[#092044]">
                        {slide.category}
                      </span>
                      <span className="rounded-full bg-[#092044]/10 px-2 py-0.5 text-[11px] font-extrabold text-[#092044]">
                        {slide.placement === "jobs"
                          ? `내 의뢰 ${slide.slot_order}번`
                          : slide.placement === "market"
                            ? `마켓 ${slide.slot_order}번`
                            : `홈 ${slide.slot_order}번`}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          live
                            ? "bg-ok/10 text-ok"
                            : expired
                              ? "bg-danger/10 text-danger"
                              : "bg-amber/15 text-amber-2"
                        }`}
                      >
                        {live ? "노출 중" : expired ? "기간 만료(자동 숨김)" : "비노출"}
                      </span>
                    </div>
                    <h3 className="mt-1.5 break-keep text-base font-extrabold text-ink">
                      {slide.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-mute">
                      {slide.duration_months}개월 · {formatDateDot(slide.starts_at)} ~{" "}
                      {formatDateDot(slide.expires_at)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <Link
                    href={`/ads/${slide.id}`}
                    prefetch
                    className="flex h-10 items-center justify-center rounded-xl border border-line text-xs font-bold text-ink"
                  >
                    랜딩 보기
                  </Link>
                  <button
                    type="button"
                    onClick={() => loadSlideIntoForm(slide)}
                    className="h-10 rounded-xl bg-navy text-xs font-bold text-white"
                  >
                    편집
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      if (!window.confirm("이 광고 배너와 랜딩페이지를 삭제하시겠습니까?")) return;
                      startTransition(async () => {
                        const res = await deleteAdSlide(slide.id);
                        if (!res.ok) {
                          setFeedback({ tone: "danger", text: res.message });
                          return;
                        }
                        if (editingId === slide.id) resetToNewForm();
                        router.refresh();
                      });
                    }}
                    className="h-10 rounded-xl border border-danger/30 text-xs font-bold text-danger disabled:opacity-50"
                  >
                    삭제
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
