"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateMemberReportStatus } from "@/app/actions/reports";
import { Notice } from "@/components/ui";
import { formatBusinessNumber } from "@/lib/format";
import { formatKstDateTime } from "@/lib/kst";
import type { MemberReportStatus } from "@/lib/member-reports";

export type AdminMemberReport = {
  id: string;
  businessNumber: string;
  companyName: string;
  reason: string;
  status: MemberReportStatus;
  createdAt: string;
  reporterName: string;
};

const STATUS_LABEL: Record<MemberReportStatus, string> = {
  pending: "미확인",
  reviewing: "검토중",
  resolved: "처리완료",
};

export function AdminReportsClient({ reports }: { reports: AdminMemberReport[] }) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function setStatus(id: string, status: MemberReportStatus) {
    setFeedback(null);
    startTransition(async () => {
      const result = await updateMemberReportStatus({ id, status });
      setFeedback(
        result.ok
          ? { tone: "ok", text: "처리 상태를 저장했습니다." }
          : { tone: "danger", text: result.message },
      );
      if (result.ok) router.refresh();
    });
  }

  if (reports.length === 0) {
    return <Notice>접수된 불량회원 신고가 없습니다.</Notice>;
  }

  return (
    <div className="space-y-3">
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}
      {reports.map((report) => (
        <article
          key={report.id}
          id={`report-${report.id}`}
          className="space-y-3 rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#092044]">{report.companyName}</h2>
              <p className="mt-1 text-xs font-bold text-[#122033]">{formatBusinessNumber(report.businessNumber)}</p>
              <p className="mt-1 text-[11px] text-[#5c6d7e]">
                {formatKstDateTime(report.createdAt)} · 신고자 {report.reporterName}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-extrabold text-[#092044]">
              {STATUS_LABEL[report.status]}
            </span>
          </div>
          <p className="whitespace-pre-wrap break-keep text-sm leading-6 text-[#122033]">{report.reason}</p>
          <div className="grid grid-cols-3 gap-2">
            {(["pending", "reviewing", "resolved"] as const).map((status) => (
              <button
                key={status}
                type="button"
                disabled={pending || report.status === status}
                onClick={() => setStatus(report.id, status)}
                className={`h-10 rounded-xl text-[11px] font-extrabold disabled:opacity-60 ${
                  report.status === status
                    ? "bg-[#092044] text-white"
                    : "border border-[#dfe6ee] bg-[#f8fafc] text-[#475569]"
                }`}
              >
                {STATUS_LABEL[status]}
              </button>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
