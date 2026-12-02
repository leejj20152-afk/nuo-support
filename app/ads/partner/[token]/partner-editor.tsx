"use client";

import { useState, useTransition } from "react";
import { savePartnerBanner } from "@/app/actions/partner-ads";
import { Field, Notice, inputClass } from "@/components/ui";
import { MAX_AD_DETAIL_IMAGES } from "@/lib/ads-constants";
import { formatKilobytes, optimizeAdImage } from "@/lib/image-optimizer";

type PartnerBannerDraft = {
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  body: string;
  detailImageUrls: string[];
  ctaLabel: string;
  ctaUrl: string;
};

export function PartnerBannerEditor({
  token,
  initial,
}: {
  token: string;
  initial: PartnerBannerDraft;
}) {
  const [title, setTitle] = useState(initial.title);
  const [subtitle, setSubtitle] = useState(initial.subtitle);
  const [bannerImageUrl, setBannerImageUrl] = useState(initial.bannerImageUrl);
  const [body, setBody] = useState(initial.body);
  const [detailImageUrls, setDetailImageUrls] = useState(initial.detailImageUrls);
  const [ctaLabel, setCtaLabel] = useState(initial.ctaLabel);
  const [ctaUrl, setCtaUrl] = useState(initial.ctaUrl);
  const [bannerInfo, setBannerInfo] = useState("");
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  async function upload(file: File, kind: "banner" | "detail") {
    const optimized = await optimizeAdImage(file, kind);
    if (!optimized.ok) return { ok: false as const, message: optimized.message };
    const formData = new FormData();
    formData.set("kind", kind);
    formData.set("partnerToken", token);
    formData.set("file", optimized.file);
    const response = await fetch("/api/ads/upload", { method: "POST", body: formData });
    const json = (await response.json().catch(() => null)) as
      | { ok: true; url: string; bytes: number }
      | { ok: false; message?: string }
      | null;
    if (!response.ok || !json || !json.ok) {
      return { ok: false as const, message: (json && !json.ok && json.message) || "이미지 업로드에 실패했습니다." };
    }
    return { ok: true as const, url: json.url, bytes: json.bytes, width: optimized.width, height: optimized.height };
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        setFeedback(null);
        startTransition(async () => {
          const result = await savePartnerBanner({
            token,
            title,
            subtitle,
            bannerImageUrl,
            body,
            detailImageUrls,
            ctaLabel,
            ctaUrl,
          });
          setFeedback(
            result.ok
              ? { tone: "ok", text: "배정된 배너를 저장했습니다. 게재 기간 동안 해당 위치에 노출됩니다." }
              : { tone: "danger", text: result.message },
          );
        });
      }}
    >
      <Field label="홍보 이미지" hint="JPG, PNG, WEBP. 배정된 배너에만 반영됩니다.">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={uploading || pending}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setUploading(true);
            const uploaded = await upload(file, "banner");
            setUploading(false);
            if (!uploaded.ok) {
              setFeedback({ tone: "danger", text: uploaded.message });
              return;
            }
            setBannerImageUrl(uploaded.url);
            setBannerInfo(`${uploaded.width}×${uploaded.height}px (${formatKilobytes(uploaded.bytes)})`);
          }}
          className="block w-full text-sm text-[#475569] file:mr-3 file:rounded-lg file:border-0 file:bg-[#092044] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
        />
      </Field>
      {bannerImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={bannerImageUrl} alt="등록한 홍보 이미지" className="h-28 w-full rounded-xl object-cover" />
      ) : null}
      {bannerInfo ? <p className="text-xs text-[#5c6d7e]">{bannerInfo}</p> : null}

      <Field label="홍보 제목">
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} className={inputClass} />
      </Field>
      <Field label="요약 문구">
        <input value={subtitle} onChange={(event) => setSubtitle(event.target.value)} maxLength={140} className={inputClass} />
      </Field>
      <Field label="안내 문구">
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={5000}
          rows={5}
          className={`${inputClass} h-auto py-3`}
        />
      </Field>
      <Field label="상세 이미지" hint={`최대 ${MAX_AD_DETAIL_IMAGES}장`}>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={uploading || pending || detailImageUrls.length >= MAX_AD_DETAIL_IMAGES}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setUploading(true);
            const uploaded = await upload(file, "detail");
            setUploading(false);
            if (!uploaded.ok) {
              setFeedback({ tone: "danger", text: uploaded.message });
              return;
            }
            setDetailImageUrls((prev) => [...prev, uploaded.url].slice(0, MAX_AD_DETAIL_IMAGES));
          }}
          className="block w-full text-sm text-[#475569] file:mr-3 file:rounded-lg file:border-0 file:bg-[#092044] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
        />
      </Field>
      {detailImageUrls.length > 0 ? (
        <ul className="space-y-1">
          {detailImageUrls.map((url) => (
            <li key={url} className="flex items-center justify-between gap-2 text-xs text-[#475569]">
              <span className="truncate">{url}</span>
              <button
                type="button"
                className="shrink-0 font-bold text-[#092044]"
                onClick={() => setDetailImageUrls((prev) => prev.filter((item) => item !== url))}
              >
                빼기
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Field label="버튼 문구">
        <input value={ctaLabel} onChange={(event) => setCtaLabel(event.target.value)} maxLength={30} className={inputClass} />
      </Field>
      <Field label="연결 링크" hint="http 또는 https 주소">
        <input value={ctaUrl} onChange={(event) => setCtaUrl(event.target.value)} placeholder="https://" className={inputClass} />
      </Field>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}
      <button
        type="submit"
        disabled={pending || uploading}
        className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#092044] text-sm font-extrabold text-white disabled:opacity-50"
      >
        {pending ? "저장 중..." : "배정된 배너 저장"}
      </button>
    </form>
  );
}
