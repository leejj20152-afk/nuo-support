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
    <div className="space-y-3">
      <Notice tone="warn">
        {status === "pending"
          ? "승인 대기 중입니다. 관리자 승인 전에는 의뢰 등록과 수락을 할 수 없습니다."
          : "로그인한 승인 회원만 이 기능을 사용할 수 있습니다."}
      </Notice>
      {!status ? (
        <Link href="/login" prefetch className="flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white">
          로그인
        </Link>
      ) : null}
    </div>
  );
}
