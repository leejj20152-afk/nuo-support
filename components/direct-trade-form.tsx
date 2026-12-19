"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { saveDirectTradePost } from "@/app/actions/direct-trade";
import { Field, Notice, PrimaryButton, inputClass } from "@/components/ui";
import {
  DIRECT_TRADE_CATEGORIES,
  DIRECT_TRADE_CONDITIONS,
  DIRECT_TRADE_TRADE_METHODS,
  MAX_DIRECT_TRADE_IMAGES,
  directTradeConditionHint,
  isDirectTradeCategory,
  normalizeDirectTradeCategory,
  normalizeDirectTradeTradeMethods,
  type DirectTradeCategory,
  type DirectTradeCondition,
  type DirectTradeMethod,
  type DirectTradeTradeMethod,
} from "@/lib/direct-trade";
import { formatWon, shortSido } from "@/lib/format";
import { optimizeDirectTradeImage } from "@/lib/image-optimizer";
import { isSido, REGIONS, SIDO_ORDER } from "@/lib/regions";

export type DirectTradeFormInitial = {
  id?: string;
  title?: string;
  category?: DirectTradeCategory;
  itemCondition?: DirectTradeCondition;
  isFree?: boolean;
  price?: number;
  sido?: string;
  sigungu?: string;
  tradeMethod?: DirectTradeMethod;
  tradeMethods?: DirectTradeTradeMethod[];
  description?: string;
  imageUrls?: string[];
};

export function DirectTradeForm({
  initial,
  defaultSido = "서울특별시",
  defaultSigungu = "전체",
  onSubmitted,
}: {
  initial?: DirectTradeFormInitial;
  defaultSido?: string;
  defaultSigungu?: string;
  onSubmitted?: (id: string) => void;
}) {
  const router = useRouter();
  const fileInputId = useId();
  const categorySelectId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const categorySelectRef = useRef<HTMLSelectElement | null>(null);
  const isEditing = Boolean(initial?.id);

  const resolvedDefaultSido =
    initial?.sido && isSido(initial.sido)
      ? initial.sido
      : isSido(defaultSido)
        ? defaultSido
        : "서울특별시";

  const [title, setTitle] = useState(initial?.title ?? "");
  const [category, setCategory] = useState<DirectTradeCategory | "">(
    initial?.category ? normalizeDirectTradeCategory(initial.category) : "",
  );
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [itemCondition, setItemCondition] = useState<DirectTradeCondition>(
    initial?.itemCondition ?? "중",
  );
  const [isFree, setIsFree] = useState(Boolean(initial?.isFree));
  const [priceDigits, setPriceDigits] = useState(
    initial?.price && initial.price > 0 ? String(initial.price) : "",
  );
  const [sido, setSido] = useState<string>(resolvedDefaultSido);
  const [sigungu, setSigungu] = useState<string>(() => {
    const candidate = initial?.sigungu ?? defaultSigungu;
    if (
      candidate &&
      candidate !== "전체" &&
      isSido(resolvedDefaultSido) &&
      REGIONS[resolvedDefaultSido].includes(candidate)
    ) {
      return candidate;
    }
    return "전체";
  });
  const [tradeMethods, setTradeMethods] = useState<DirectTradeTradeMethod[]>(() =>
    normalizeDirectTradeTradeMethods(initial?.tradeMethods, initial?.tradeMethod),
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [imageUrls, setImageUrls] = useState<string[]>(initial?.imageUrls ?? []);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const sigunguList = isSido(sido) ? REGIONS[sido] : [];

  function handleSidoChange(nextSido: string) {
    setSido(nextSido);
    setSigungu("전체");
  }

  async function handleFilesChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_DIRECT_TRADE_IMAGES - imageUrls.length;
    if (remaining <= 0) {
      setErrorMessage(`사진은 최대 ${MAX_DIRECT_TRADE_IMAGES}장까지 첨부할 수 있습니다.`);
      return;
    }

    setErrorMessage(null);
    setUploading(true);
    try {
      const slice = files.slice(0, remaining);
      const uploaded: string[] = [];

      for (const rawFile of slice) {
        const optimized = await optimizeDirectTradeImage(rawFile);
        if (!optimized.ok) {
          setErrorMessage(optimized.message);
          break;
        }

        const fd = new FormData();
        fd.append("file", optimized.file);
        const res = await fetch("/api/market-direct/upload", {
          method: "POST",
          body: fd,
        });
        const json = (await res.json()) as { ok?: boolean; url?: string; message?: string };
        if (!res.ok || !json.ok || !json.url) {
          setErrorMessage(json.message ?? "사진 업로드에 실패했습니다.");
          break;
        }
        uploaded.push(json.url);
      }

      if (uploaded.length > 0) {
        setImageUrls((prev) => [...prev, ...uploaded].slice(0, MAX_DIRECT_TRADE_IMAGES));
      }
    } catch {
      setErrorMessage("사진 업로드 중 네트워크 오류가 발생했습니다.");
    } finally {
      setUploading(false);
    }
  }

  function removeImage(index: number) {
    setImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  function makePrimaryImage(index: number) {
    if (index <= 0) return;
    setImageUrls((prev) => {
      if (index >= prev.length) return prev;
      const target = prev[index];
      return [target, ...prev.filter((_, idx) => idx !== index)];
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading || pending) return;
    setErrorMessage(null);

    if (!isDirectTradeCategory(category)) {
      const msg = "카테고리를 선택해 주세요.";
      setCategoryError(msg);
      setErrorMessage(msg);
      categorySelectRef.current?.focus();
      return;
    }
    setCategoryError(null);

    if (tradeMethods.length === 0) {
      setErrorMessage("거래 방식을 1개 이상 선택해 주세요.");
      return;
    }

    const price = isFree ? 0 : Number(priceDigits || "0");
    startTransition(async () => {
      if (isEditing && initial?.id) {
        try {
          const res = await fetch(`/api/market-direct/${initial.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title,
              category,
              itemCondition,
              isFree,
              price,
              sido,
              sigungu,
              tradeMethods,
              description,
              imageUrls,
            }),
          });
          const json = (await res.json()) as {
            ok?: boolean;
            id?: string;
            message?: string;
          };
          if (!res.ok || !json.ok || !json.id) {
            setErrorMessage(json.message ?? "게시글을 수정하지 못했습니다.");
            return;
          }
          if (onSubmitted) {
            onSubmitted(json.id);
          } else {
            router.push(`/market-direct/${json.id}`);
          }
          router.refresh();
          return;
        } catch {
          setErrorMessage("수정 요청 중 네트워크 오류가 발생했습니다.");
          return;
        }
      }

      const result = await saveDirectTradePost({
        id: initial?.id,
        title,
        category,
        itemCondition,
        isFree,
        price,
        sido,
        sigungu,
        tradeMethods,
        description,
        imageUrls,
      });

      if (!result.ok) {
        setErrorMessage(result.message);
        return;
      }

      if (onSubmitted) {
        onSubmitted(result.id);
      } else {
        router.push(`/market-direct/${result.id}`);
      }
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="pointer-events-auto space-y-4 px-5 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-8"
    >
      {errorMessage ? <Notice tone="danger">{errorMessage}</Notice> : null}

      {/* 1. 사진 업로드 */}
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-[#092044]">
            물품 사진{" "}
            <span className="text-xs font-medium text-[#64748b]">
              ({imageUrls.length}/{MAX_DIRECT_TRADE_IMAGES})
            </span>
          </span>
          <span className="text-[11px] font-medium text-[#5c6d7e]">
            최대 {MAX_DIRECT_TRADE_IMAGES}장 · 자동 리사이즈/WebP 압축
          </span>
        </div>
        <p className="mb-2 break-keep text-[11.5px] leading-4.5 text-[#5c6d7e]">
          첫 번째 사진이 게시판 대표 썸네일로 표시되며, 이후 최대 3장은 부속 사진으로 사용됩니다.
        </p>
        <p className="mb-2 break-keep text-[11.5px] leading-4.5 text-[#7a5608]">
          장비 옆에 오늘 날짜와 업체명을 적은 메모지를 함께 촬영하면 신뢰도가 높아집니다.
        </p>

        <input
          id={fileInputId}
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={uploading || pending}
          onChange={handleFilesChange}
          className="sr-only"
        />

        <div className="no-scrollbar flex items-center gap-2.5 overflow-x-auto py-1">
          {imageUrls.length < MAX_DIRECT_TRADE_IMAGES ? (
            <label
              htmlFor={uploading || pending ? undefined : fileInputId}
              aria-disabled={uploading || pending}
              className={`pointer-events-auto relative flex h-20 w-20 shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-[#c89516]/70 bg-[#fdf8ed] text-xs font-extrabold text-[#092044] transition active:bg-[#f8edd4] ${
                uploading || pending ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="#c89516"
                strokeWidth={2}
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              </svg>
              <span className="text-[11px] leading-tight">{uploading ? "업로드중" : "사진 추가"}</span>
              {imageUrls.length === 0 ? (
                <span className="mt-0.5 rounded bg-[#092044]/90 px-1.5 py-0.5 text-[9px] font-extrabold leading-none whitespace-nowrap text-[#f5d47a]">
                  대표(썸네일)
                </span>
              ) : null}
            </label>
          ) : null}

          {imageUrls.map((url, index) => (
            <div
              key={`${url}-${index}`}
              className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] bg-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`첨부 사진 ${index + 1}`} className="h-full w-full object-cover" />
              {index === 0 ? (
                <span className="absolute inset-x-1 bottom-1 rounded bg-[#092044]/90 px-1 py-0.5 text-center text-[9px] font-extrabold leading-tight whitespace-nowrap text-[#f5d47a]">
                  대표(썸네일)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => makePrimaryImage(index)}
                  aria-label={`사진 ${index + 1}을 대표 썸네일로 설정`}
                  className="absolute inset-x-1 bottom-1 cursor-pointer rounded bg-[#092044]/75 px-1 py-0.5 text-center text-[9px] font-bold leading-tight whitespace-nowrap text-white transition hover:bg-[#092044]"
                >
                  대표로 설정
                </button>
              )}
              <button
                type="button"
                onClick={() => removeImage(index)}
                aria-label={`사진 ${index + 1} 삭제`}
                className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#092044]/85 text-[11px] font-extrabold text-white"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 제목 */}
      <Field label="제목">
        <input
          type="text"
          required
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: 오케이포스 ZED-2 듀얼모니터 세트 판매합니다"
          className={inputClass}
        />
      </Field>

      {/* 3. 카테고리 (필수 셀렉트) */}
      <div>
        <label
          htmlFor={categorySelectId}
          className="mb-1.5 flex items-center gap-1 text-sm font-bold text-[#092044]"
        >
          <span>카테고리</span>
          <span className="text-xs font-extrabold text-[#b42318]" aria-hidden="true">
            *
          </span>
        </label>
        <select
          id={categorySelectId}
          ref={categorySelectRef}
          name="category"
          required
          aria-required="true"
          aria-invalid={Boolean(categoryError)}
          value={category}
          onChange={(e) => {
            const next = e.target.value;
            setCategory(isDirectTradeCategory(next) ? next : "");
            if (isDirectTradeCategory(next)) {
              setCategoryError(null);
            }
          }}
          className={`${inputClass} cursor-pointer ${
            category === "" ? "text-[#64748b]" : "font-bold text-[#092044]"
          } ${categoryError ? "border-[#b42318] focus:border-[#b42318]" : ""}`}
        >
          <option value="">카테고리를 선택해 주세요</option>
          {DIRECT_TRADE_CATEGORIES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        {categoryError ? (
          <p role="alert" className="mt-1 text-xs font-semibold text-[#b42318]">
            {categoryError}
          </p>
        ) : null}
      </div>

      {/* 4. 물품 상태 */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-sm font-bold text-[#092044]">물품 상태</span>
          <span className="text-xs font-medium text-[#7a5608]">
            {directTradeConditionHint(itemCondition)}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {DIRECT_TRADE_CONDITIONS.map((cond) => {
            const active = itemCondition === cond;
            return (
              <button
                key={cond}
                type="button"
                aria-pressed={active}
                onClick={() => setItemCondition(cond)}
                className={`flex h-11 items-center justify-center rounded-xl border text-sm font-extrabold transition-colors ${
                  active
                    ? "border-[#092044] bg-[#092044] text-white"
                    : "border-[#dfe6ee] bg-white text-[#475569]"
                }`}
              >
                {cond}급 ({cond})
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. 가격 / 나눔 */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-sm font-bold text-[#092044]">가격</span>
          <div className="inline-flex rounded-lg border border-[#dfe6ee] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setIsFree(false)}
              className={`rounded-md px-2.5 py-1 text-xs font-extrabold transition-colors ${
                !isFree ? "bg-[#092044] text-white" : "text-[#5c6d7e]"
              }`}
            >
              판매
            </button>
            <button
              type="button"
              onClick={() => {
                setIsFree(true);
                setPriceDigits("");
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-extrabold transition-colors ${
                isFree ? "bg-[#c89516] text-[#092044]" : "text-[#5c6d7e]"
              }`}
            >
              무료 나눔
            </button>
          </div>
        </div>

        {isFree ? (
          <div className="flex h-12 items-center justify-between rounded-xl border border-[#c89516]/50 bg-[#fdf8ed] px-3.5 text-sm font-extrabold text-[#946c0a]">
            <span>무료 나눔 물품으로 등록됩니다</span>
            <span className="rounded-full bg-[#092044] px-2.5 py-0.5 text-xs text-[#f5d47a]">나눔</span>
          </div>
        ) : (
          <div className="relative">
            <input
              type="text"
              inputMode="numeric"
              required={!isFree}
              aria-label="가격"
              value={priceDigits ? formatWon(Number(priceDigits)) : ""}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                setPriceDigits(digits.replace(/^0+/, ""));
              }}
              placeholder="가격 입력"
              className={`${inputClass} pr-9 text-right font-bold tabular-nums`}
            />
            <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm font-bold text-[#5c6d7e]">
              원
            </span>
          </div>
        )}
      </div>

      {/* 6. 거래 지역 & 거래 방식 */}
      <div>
        <span className="mb-1.5 block text-sm font-bold text-[#092044]">거래 지역</span>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="거래 시·도"
            value={sido}
            onChange={(e) => handleSidoChange(e.target.value)}
            className={inputClass}
          >
            {SIDO_ORDER.map((item) => (
              <option key={item} value={item}>
                {shortSido(item)} ({item})
              </option>
            ))}
          </select>

          <select
            aria-label="거래 시·군·구"
            value={sigungu}
            onChange={(e) => setSigungu(e.target.value)}
            className={inputClass}
          >
            <option value="전체">{shortSido(sido)} 전체</option>
            {sigunguList.map((sg) => (
              <option key={sg} value={sg}>
                {sg}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-sm font-bold text-[#092044]">거래 방식</span>
        <p className="mb-2 text-[11.5px] leading-4.5 text-[#5c6d7e]">
          가능한 거래 방식을 모두 선택해 주세요. 복수 선택할 수 있습니다.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {DIRECT_TRADE_TRADE_METHODS.map((method) => {
            const active = tradeMethods.includes(method);
            return (
              <button
                key={method}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setTradeMethods((prev) =>
                    prev.includes(method)
                      ? prev.filter((item) => item !== method)
                      : [...prev, method],
                  )
                }
                className={`flex min-h-11 items-center justify-center rounded-xl border px-2 text-center text-[12.5px] font-extrabold leading-tight transition-colors ${
                  active
                    ? "border-[#092044] bg-[#092044] text-white"
                    : "border-[#dfe6ee] bg-white text-[#475569]"
                }`}
              >
                {method}
              </button>
            );
          })}
        </div>
      </div>

      {/* 7. 상세 설명 */}
      <Field
        label="상세 설명"
        hint="모델명, 제조년월/사용 기간, 구성품(어댑터·케이블 포함 여부), 작동 상태 등을 적어 주세요."
      >
        <textarea
          required
          rows={5}
          maxLength={3000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="예: 매장 철거 후 보관 중인 장비입니다. 터치·영수증 출력 정상 작동 확인했으며 전원 어댑터 포함입니다."
          className="w-full resize-y rounded-xl border border-[#dfe6ee] bg-white px-3.5 py-3 text-base leading-6 text-[#122033] outline-none transition placeholder:text-[#94a3b8] focus:border-[#092044] focus:ring-2 focus:ring-[#092044]/12"
        />
      </Field>

      <div className="rounded-xl border border-[#c89516]/40 bg-[#fdf8ed] px-3.5 py-2.5 text-xs leading-5 text-[#7a5608]">
        직거래는 회원 간 자율 거래이며, 결제·배송 및 물품 상태에 대한 확인은 거래 당사자 간 직접 진행해 주세요.
      </div>

      <PrimaryButton type="submit" pending={pending || uploading}>
        {uploading
          ? "사진 업로드 중..."
          : isEditing
            ? "수정 내용 저장하기"
            : "직거래 물건 등록하기"}
      </PrimaryButton>
    </form>
  );
}
