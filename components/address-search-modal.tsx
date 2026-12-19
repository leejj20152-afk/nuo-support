"use client";

import { useEffect, useRef, useState } from "react";
import { ModalPortal, useBodyScrollLock } from "@/components/modal-portal";

type KakaoPostcodeData = {
  zonecode: string;
  address: string;
  roadAddress: string;
  jibunAddress: string;
  autoRoadAddress?: string;
  autoJibunAddress?: string;
  userSelectedType?: "R" | "J";
  bname?: string;
  buildingName?: string;
  apartment?: "Y" | "N";
  addressType?: "R" | "J";
};

type KakaoPostcodeInstance = {
  embed: (element: HTMLElement, options?: { autoClose?: boolean }) => void;
};

type KakaoPostcodeConstructor = new (options: {
  oncomplete: (data: KakaoPostcodeData) => void;
  width?: string | number;
  height?: string | number;
}) => KakaoPostcodeInstance;

declare global {
  interface Window {
    kakao?: {
      Postcode?: KakaoPostcodeConstructor;
    };
    daum?: {
      Postcode?: KakaoPostcodeConstructor;
    };
  }
}

const KAKAO_POSTCODE_SCRIPT_URL =
  "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";

function resolvePostcodeConstructor(): KakaoPostcodeConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  return window.kakao?.Postcode ?? window.daum?.Postcode;
}

function loadKakaoPostcodeScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (resolvePostcodeConstructor()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${KAKAO_POSTCODE_SCRIPT_URL}"]`,
    );
    if (existing) {
      if (resolvePostcodeConstructor()) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("주소 검색 스크립트를 불러오지 못했습니다.")),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = KAKAO_POSTCODE_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("주소 검색 스크립트를 불러오지 못했습니다."));
    document.head.appendChild(script);
  });
}

function formatSelectedKakaoAddress(data: KakaoPostcodeData): string {
  const selectedType = data.userSelectedType ?? data.addressType ?? "R";

  if (selectedType === "J") {
    const jibunBase =
      data.jibunAddress ||
      data.autoJibunAddress ||
      data.address ||
      data.roadAddress ||
      data.autoRoadAddress ||
      "";
    return data.buildingName && !jibunBase.includes(data.buildingName)
      ? `${jibunBase} (${data.buildingName})`.trim()
      : jibunBase.trim();
  }

  const roadBase =
    data.roadAddress ||
    data.autoRoadAddress ||
    data.address ||
    data.jibunAddress ||
    data.autoJibunAddress ||
    "";
  const extras: string[] = [];
  if (data.bname && /[동로가]$/.test(data.bname)) {
    extras.push(data.bname);
  }
  if (data.buildingName && !roadBase.includes(data.buildingName)) {
    extras.push(data.buildingName);
  }
  const fullAddr = extras.length > 0 ? `${roadBase} (${extras.join(", ")})` : roadBase;
  return fullAddr.trim();
}

export function AddressSearchModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (result: { postcode: string; address: string }) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const onSelectRef = useRef(onSelect);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    onCloseRef.current = onClose;
    onSelectRef.current = onSelect;
  }, [onClose, onSelect]);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    loadKakaoPostcodeScript()
      .then(() => {
        if (cancelled) return;
        const container = containerRef.current;
        const PostcodeCtor = resolvePostcodeConstructor();
        if (!container || !PostcodeCtor) {
          setLoadError("주소 검색 모듈을 초기화하지 못했습니다. 주소를 직접 입력해 주세요.");
          return;
        }
        container.innerHTML = "";
        setLoadError("");

        const instance = new PostcodeCtor({
          width: "100%",
          height: "100%",
          oncomplete: (data) => {
            onSelectRef.current({
              postcode: (data.zonecode ?? "").trim(),
              address: formatSelectedKakaoAddress(data),
            });
            onCloseRef.current();
          },
        });
        instance.embed(container, { autoClose: false });
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(
            "네트워크 환경으로 인해 자동 주소 검색창을 열지 못했습니다. 기본 주소란에 직접 입력하실 수 있습니다.",
          );
        }
      });

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!open) return null;

  return (
    <ModalPortal>
      <div className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center px-4">
        <div
          aria-hidden="true"
          onClick={onClose}
          className="pointer-events-auto fixed inset-0 bg-[#092044]/65 backdrop-blur-[2px]"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="우편번호 및 도로명·지번 주소 검색"
          className="pointer-events-auto relative z-10 flex h-[min(540px,84dvh)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-2xl"
        >
        <div className="flex items-center justify-between border-b border-[#e8eef3] px-4 py-3.5">
          <div>
            <p className="text-[11px] font-bold text-[#c89516]">도로명 · 지번 · 우편번호</p>
            <h3 className="text-sm font-extrabold text-[#092044]">업체 주소지 검색</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-1 text-xs font-bold text-[#5c6d7e] hover:text-[#092044]"
          >
            닫기
          </button>
        </div>

        {loadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-sm font-semibold leading-6 text-[#b42318]">{loadError}</p>
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl bg-[#092044] px-4 text-xs font-bold text-white"
            >
              직접 입력하기
            </button>
          </div>
        ) : (
          <div ref={containerRef} className="min-h-0 flex-1 bg-white" />
        )}
        </div>
      </div>
    </ModalPortal>
  );
}
