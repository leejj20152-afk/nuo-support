"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatKilobytes, optimizeIdPhoto } from "@/lib/image-optimizer";
import type { MemberStatus } from "@/lib/types";

type Props = {
  profileId: string;
  hasIdPhoto: boolean;
  memberStatus: MemberStatus;
};

export function IdPhotoCard({ profileId, hasIdPhoto, memberStatus }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [registered, setRegistered] = useState(hasIdPhoto);
  const [cacheBust, setCacheBust] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  async function handleSelect(file: File | null) {
    if (!file) return;
    setFeedback(null);
    setUploading(true);
    try {
      const optimized = await optimizeIdPhoto(file);
      if (!optimized.ok) {
        setFeedback({ tone: "danger", text: optimized.message });
        return;
      }

      const formData = new FormData();
      formData.set("file", optimized.file);

      const response = await fetch("/api/me/id-photo", {
        method: "POST",
        body: formData,
      });
      const json = (await response.json().catch(() => null)) as
        | { ok: true; bytes: number; message?: string }
        | { ok: false; message?: string }
        | null;

      if (!response.ok || !json || !json.ok) {
        setFeedback({
          tone: "danger",
          text: (json && !json.ok && json.message) || "증명사진 업로드에 실패했습니다.",
        });
        return;
      }

      setRegistered(true);
      setCacheBust(Date.now());
      setFeedback({
        tone: "ok",
        text: `증명사진이 저장되었습니다. (${optimized.width}×${optimized.height}px · ${formatKilobytes(json.bytes)})`,
      });
      router.refresh();
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const photoSrc = registered
    ? `/api/id-photo/${profileId}${cacheBust ? `?v=${cacheBust}` : ""}`
    : null;

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          가입확인서 · 업체 관계자 증명사진
        </h3>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
            registered
              ? "border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
              : "border-[#e6cfa3] bg-[#fdf8ed] text-[#8a6209]"
          }`}
        >
          {registered ? "등록 완료" : "미등록"}
        </span>
      </div>

      <div className="mt-3.5 flex items-start gap-4">
        <div className="h-32 w-24 shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] bg-[#f8fafc] shadow-xs">
          {photoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoSrc}
              alt="등록된 업체 관계자 증명사진"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[#7c8ea0]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                className="h-7 w-7"
                aria-hidden="true"
              >
                <circle cx="12" cy="8.5" r="3.5" />
                <path strokeLinecap="round" d="M5.5 19.5a6.5 6.5 0 0 1 13 0" />
              </svg>
              <span className="text-[10px] font-semibold leading-3.5">사진 없음</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <p className="text-xs leading-5 text-[#5c6d7e]">
            {memberStatus === "approved"
              ? "승인 완료된 회원의 증명사진은 실제 매칭이 성사된 의뢰자 및 관리자에게만 안전하게 공개됩니다."
              : "현재 승인 대기/검토 상태이며, 증명사진은 가입 심사 관리자와 본인만 열람할 수 있습니다."}
          </p>

          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const selected = event.target.files?.[0] ?? null;
              void handleSelect(selected);
            }}
            className="hidden"
          />

          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="flex h-10 items-center justify-center rounded-xl bg-[#092044] px-3.5 text-xs font-bold text-white transition active:bg-[#123163] disabled:opacity-50"
          >
            {uploading
              ? "최적화 · 업로드 중..."
              : registered
                ? "증명사진 변경"
                : "증명사진 등록"}
          </button>

          {feedback ? (
            <p
              className={`text-xs font-semibold leading-4.5 ${
                feedback.tone === "ok" ? "text-[#0f6b63]" : "text-[#b42318]"
              }`}
            >
              {feedback.text}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
