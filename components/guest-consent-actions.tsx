"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui";
import { SIGNUP_PURPOSE_NOTICE, markSignupPurposeNoticeSeen } from "@/lib/signup-notice";

export function GuestConsentActions() {
  const router = useRouter();
  const checkboxRef = useRef<HTMLInputElement>(null);
  const [agreed, setAgreed] = useState(false);
  const [showWarning, setShowWarning] = useState(false);
  const [purposeNoticeOpen, setPurposeNoticeOpen] = useState(false);

  useEffect(() => {
    router.prefetch("/signup?agreed=1");
  }, [router]);

  return (
    <div className="mt-4 border-t border-[#e8eef3] pt-4">
      <label
        className={`flex min-h-11 cursor-pointer select-none items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors ${
          agreed
            ? "border-[#092044]/35 bg-[#f8fafc]"
            : showWarning
              ? "border-[#b42318]/55 bg-[#fef5f4]"
              : "border-[#dfe6ee] bg-[#f8fafc] hover:border-[#cbd5e1]"
        }`}
      >
        <input
          ref={checkboxRef}
          type="checkbox"
          checked={agreed}
          onChange={(event) => {
            const next = event.target.checked;
            setAgreed(next);
            if (next) setShowWarning(false);
          }}
          className="h-5 w-5 shrink-0 cursor-pointer rounded accent-[#092044]"
        />
        <span className="break-keep text-sm font-bold leading-5 text-[#092044]">
          위 모든 사항에 동의합니다.
        </span>
      </label>

      {showWarning && !agreed ? (
        <p role="alert" className="mt-2 break-keep px-1 text-xs font-semibold leading-5 text-[#b42318]">
          필독 사항 확인 후 &lsquo;위 모든 사항에 동의합니다.&rsquo;에 체크해 주세요.
        </p>
      ) : null}

      <div className="mt-3.5 grid grid-cols-2 gap-2">
        {agreed ? (
          <button
            type="button"
            onClick={() => setPurposeNoticeOpen(true)}
            className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white transition-colors active:bg-[#123163]"
          >
            회원가입
          </button>
        ) : (
          <button
            type="button"
            aria-disabled="true"
            onClick={() => {
              setShowWarning(true);
              checkboxRef.current?.focus();
            }}
            className="flex h-12 cursor-not-allowed items-center justify-center rounded-xl bg-[#092044]/35 text-sm font-bold text-white/95 transition-colors"
          >
            회원가입
          </button>
        )}
        <Link
          href="/login"
          prefetch
          className="flex h-12 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] transition-colors active:bg-[#f8fafc]"
        >
          로그인
        </Link>
      </div>

      {purposeNoticeOpen ? (
        <Modal
          title="가입 목적 선택 안내"
          body={SIGNUP_PURPOSE_NOTICE}
          actionLabel="확인하고 가입하기"
          onClose={() => {
            setPurposeNoticeOpen(false);
            markSignupPurposeNoticeSeen();
            router.push("/signup?agreed=1");
          }}
        />
      ) : null}
    </div>
  );
}
