"use client";

import { useRouter } from "next/navigation";
import { AdminJobDeleteButton } from "@/components/admin-job-delete-button";

export function AdminDeletePanel({ jobId, jobLabel }: { jobId: string; jobLabel: string }) {
  const router = useRouter();
  return (
    <section className="rounded-2xl border border-[#f1c4c0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
      <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">관리자 전용</p>
      <p className="mt-1.5 mb-3 text-xs leading-5 text-[#5c6d7e]">
        상태와 관계없이 이 의뢰를 영구삭제합니다. 삭제 후 의뢰 관리 화면으로 이동합니다.
      </p>
      <AdminJobDeleteButton
        jobId={jobId}
        jobLabel={jobLabel}
        size="lg"
        onDeleted={() => {
          router.push("/admin/jobs");
          router.refresh();
        }}
      />
    </section>
  );
}
