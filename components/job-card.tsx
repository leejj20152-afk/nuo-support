import Link from "next/link";
import { StatusPill } from "@/components/ui";
import { formatVisit, formatWon, shortSido } from "@/lib/format";
import type { JobSummary } from "@/lib/types";

export function JobCard({ job }: { job: JobSummary }) {
  const displayStatus = job.completed_at ? "completed" : job.status;

  return (
    <Link
      href={`/jobs/${job.id}`}
      className="block rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_8px_rgba(9,32,68,0.04)] transition active:scale-[0.995] active:bg-[#f8fafc]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="inline-flex rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-2 py-0.5 text-[11px] font-bold text-[#092044]">
            {job.work_type}
          </span>
          <h2 className="mt-1.5 text-base font-extrabold leading-snug text-[#092044]">
            {shortSido(job.sido)} {job.sigungu}
          </h2>
        </div>
        <div className="text-right">
          <p className="text-base font-extrabold text-[#092044]">{formatWon(job.fee)}원</p>
          <div className="mt-1">
            <StatusPill status={displayStatus} />
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-xs font-medium text-[#5c6d7e]">{formatVisit(job.visit_at)}</p>
      <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-[#122033]">{job.description}</p>
    </Link>
  );
}
