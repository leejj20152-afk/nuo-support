"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const emptySubscribe = () => () => {};

/**
 * 모든 모달·팝업을 document.body 직하단으로 포털 렌더링하여
 * 부모 컨테이너의 pointer-events-none, overflow-hidden/clip, transform, 낮은 z-index 영향을 원천 차단합니다.
 */
export function ModalPortal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  if (!mounted || typeof document === "undefined") {
    return null;
  }

  return createPortal(children, document.body);
}

let activeScrollLockCount = 0;
let savedBodyOverflow = "";

/**
 * 중첩 모달(예: 의뢰등록 시트 위의 '가맹점 세부정보 안내' 팝업)이 동시에 열리고 닫혀도
 * body overflow 잠금 상태가 꼬이지 않도록 참조 카운트로 관리합니다.
 * inert / aria-hidden / document touchmove 차단을 사용하지 않아 모달 내부 스크롤·클릭·파일 선택을 막지 않습니다.
 */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked || typeof document === "undefined") return;

    if (activeScrollLockCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    activeScrollLockCount += 1;

    return () => {
      activeScrollLockCount = Math.max(0, activeScrollLockCount - 1);
      if (activeScrollLockCount === 0) {
        document.body.style.overflow = savedBodyOverflow;
      }
    };
  }, [locked]);
}
