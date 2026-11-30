"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatKilobytes, optimizeIdPhoto } from "@/lib/image-optimizer";
import type { IdPhotoKind, MemberStatus, MemberType } from "@/lib/types";

type Props = {
  profileId: string;
  memberType: MemberType;
  hasIdPhoto: boolean;
  initialPhotoKind?: IdPhotoKind;
  memberStatus: MemberStatus;
};

export function IdPhotoCard({
  profileId,
  memberType,
  hasIdPhoto,
  initialPhotoKind = "id_photo",
  memberStatus,
}: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const isFreelancer = memberType === "freelancer";
  const [photoKind, setPhotoKind] = useState<IdPhotoKind>(
    isFreelancer ? "id_photo" : initialPhotoKind,
  );
  const [savedKind, setSavedKind] = useState<IdPhotoKind>(
    isFreelancer ? "id_photo" : initialPhotoKind,
  );
  const [registered, setRegistered] = useState(hasIdPhoto);
  const [cacheBust, setCacheBust] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);

  const effectiveMode: IdPhotoKind = isFreelancer ? "id_photo" : photoKind;

  async function handleSelect(file: File | null) {
    if (!file) return;
    setFeedback(null);
    setUploading(true);
    try {
      const optimized = await optimizeIdPhoto(file, {
        strictPortrait: isFreelancer || effectiveMode === "id_photo",
        mode: effectiveMode,
      });
      if (!optimized.ok) {
        setFeedback({ tone: "danger", text: optimized.message });
        return;
      }

      const formData = new FormData();
      formData.set("file", optimized.file);
      formData.set("photoKind", effectiveMode);

      const response = await fetch("/api/me/id-photo", {
        method: "POST",
        body: formData,
      });
      const json = (await response.json().catch(() => null)) as
        | { ok: true; bytes: number; photoKind?: IdPhotoKind; message?: string }
        | { ok: false; message?: string }
        | null;

      if (!response.ok || !json || !json.ok) {
        setFeedback({
          tone: "danger",
          text:
            (json && !json.ok && json.message) ||
            (effectiveMode === "company_logo"
              ? "업체 로고 업로드에 실패했습니다."
              : "증명사진 업로드에 실패했습니다."),
        });
        return;
      }

      const confirmedKind: IdPhotoKind = isFreelancer
        ? "id_photo"
        : json.photoKind === "company_logo"
          ? "company_logo"
          : effectiveMode;

      setRegistered(true);
      setSavedKind(confirmedKind);
      setCacheBust(Date.now());
      setFeedback({
        tone: "ok",
        text: `${confirmedKind === "company_logo" ? "업체 로고 이미지" : "증명사진"}가 저장되었습니다. (${optimized.width}×${optimized.height}px · ${formatKilobytes(json.bytes)})`,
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
          {isFreelancer
            ? "가입확인서 · 프리랜서 본인 증명사진"
            : "가입확인서 · 업체 관계자 증명사진 / 업체 로고"}
        </h3>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
            registered
              ? "border-[#bfe3dc] bg-[#f2fbf9] text-[#0f6b63]"
              : "border-[#e6cfa3] bg-[#fdf8ed] text-[#8a6209]"
          }`}
        >
          {registered
            ? savedKind === "company_logo" && !isFreelancer
              ? "업체 로고 등록됨"
              : "증명사진 등록됨"
            : "미등록"}
        </span>
      </div>

      {/* 업체 관계자인 경우: 증명사진 / 업체 로고 대체 선택 토글 */}
      {!isFreelancer ? (
        <div className="mt-3 space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
            <button
              type="button"
              onClick={() => {
                setPhotoKind("id_photo");
                setFeedback(null);
              }}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                photoKind === "id_photo"
                  ? "bg-[#092044] text-white shadow-xs"
                  : "text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              관계자 증명사진
            </button>
            <button
              type="button"
              onClick={() => {
                setPhotoKind("company_logo");
                setFeedback(null);
              }}
              className={`h-9 rounded-lg text-xs font-bold transition-colors ${
                photoKind === "company_logo"
                  ? "bg-[#092044] text-white shadow-xs"
                  : "text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              업체 로고로 대체
            </button>
          </div>
          <p className="text-[11px] leading-4.5 text-[#5c6d7e]">
            업체 관계자 증명사진이 없는 경우 <strong className="font-bold text-[#092044]">업체 로고 이미지</strong>로 대체 업로드·등록할 수 있습니다.
          </p>
        </div>
      ) : (
        <p className="mt-2.5 rounded-xl border border-[#c89516]/35 bg-[#fdf8ed] px-3 py-2 text-[11px] font-semibold leading-4.5 text-[#7a5608]">
          프리랜서 회원은 로고 대체 없이 <strong className="font-extrabold text-[#092044]">본인 정면 증명사진만</strong> 허용되며, 로고·배너·일반 사진은 자동 차단됩니다.
        </p>
      )}

      <div className="mt-3.5 flex items-start gap-4">
        <div className="h-32 w-24 shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] bg-[#f8fafc] shadow-xs">
          {photoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoSrc}
              alt={
                savedKind === "company_logo" && !isFreelancer
                  ? "등록된 업체 로고 이미지"
                  : "등록된 증명사진"
              }
              className={`h-full w-full ${
                savedKind === "company_logo" && !isFreelancer
                  ? "bg-white object-contain p-1.5"
                  : "object-cover"
              }`}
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
              <span className="text-[10px] font-semibold leading-3.5">
                {effectiveMode === "company_logo" ? "로고 없음" : "사진 없음"}
              </span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <p className="text-xs leading-5 text-[#5c6d7e]">
            {memberStatus === "approved"
              ? "등록된 증명사진(또는 업체 로고)은 실제 매칭이 성사된 상대방 및 관리자에게만 안전하게 공개됩니다."
              : "현재 승인 대기/검토 상태이며, 등록 이미지는 가입 심사 관리자와 본인만 열람할 수 있습니다."}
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
              ? "검증 · 업로드 중..."
              : effectiveMode === "company_logo"
                ? registered && savedKind === "company_logo"
                  ? "업체 로고 변경"
                  : "업체 로고 업로드"
                : registered && savedKind === "id_photo"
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
