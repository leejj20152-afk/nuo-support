import Link from "next/link";
import type { MemberStatus } from "@/lib/types";
import { Notice } from "@/components/ui";

export function ApprovalGate({ status }: { status: MemberStatus | null }) {
  if (status === "rejected") {
    return (
      <Notice tone="danger">
        가입 신청이 거절되었습니다. 의뢰 등록과 수락은 승인된 회원만 할 수 있습니다.
      </Notice>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
        회원 인증 안내
      </p>
      <p className="text-sm leading-6 text-[#5c6d7e]">
        {status === "pending"
          ? "현재 가입 승인 대기 중입니다. 관리자 승인 완료 후 의뢰 등록과 현장 수락을 이용할 수 있습니다."
          : "로그인한 승인 회원만 이 기능을 이용할 수 있습니다."}
      </p>
      {!status ? (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Link
            href="/login"
            prefetch
            className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white active:bg-[#123163]"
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
      ) : null}
    </div>
  );
}
