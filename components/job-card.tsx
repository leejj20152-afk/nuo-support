import Link from "next/link";
import { StatusPill } from "@/components/ui";
import { formatWon, shortSido } from "@/lib/format";
import type { JobSummary } from "@/lib/types";

export function JobCard({ job }: { job: JobSummary }) {
  const displayStatus = job.completed_at ? "completed" : job.status;
  const requesterName = job.requester_label?.trim() || "회원사";
  const regionText = `${shortSido(job.sido)} ${job.sigungu}`;

  return (
    <Link
      href={`/jobs/${job.id}`}
      className="flex items-center justify-between gap-2.5 rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-2.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)] transition hover:border-[#cbd5e1] active:scale-[0.995] active:bg-[#f8fafc]"
    >
      <div className="min-w-0 flex-1 space-y-1">
        {/* 1) 의뢰자(사업자명, 굵은 폰트) -> 2) 의뢰지역(시/도 시/군/구까지만) */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-tight">
          <span className="max-w-[11.5rem] truncate text-[13.5px] font-bold text-[#092044]">
            {requesterName}
          </span>
          <span className="text-[#cbd5e1]" aria-hidden="true">
            ·
          </span>
          <span className="whitespace-nowrap text-xs font-medium text-[#475569]">
            {regionText}
          </span>
        </div>

        {/* 3) 의뢰유형 -> 4) 상태 뱃지 (요청중 노랑 / 진행중 빨강 / 작업완료 회색) */}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex shrink-0 items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
            {job.work_type}
          </span>
          <StatusPill status={displayStatus} compact />
        </div>
      </div>

      {/* 5) 의뢰금액 (박스 우측 끝자락) */}
      <div className="shrink-0 pl-1 text-right">
        <p className="whitespace-nowrap text-sm font-extrabold tracking-tight tabular-nums text-[#092044]">
          {formatWon(job.fee)}원
        </p>
      </div>
    </Link>
  );
}
