import Link from "next/link";
import { formatVisit, formatWon, jobStatusLabel, shortSido } from "@/lib/format";
import type { JobSummary } from "@/lib/types";

export function JobCard({ job }: { job: JobSummary }) {
  return (
    <Link
      href={`/jobs/${job.id}`}
      className="block rounded-2xl border border-line bg-white p-4 shadow-sm transition-transform active:scale-[0.99] active:bg-paper/60"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-amber-2">{job.work_type}</p>
          <h2 className="mt-1 text-lg font-extrabold leading-snug">
            {shortSido(job.sido)} {job.sigungu}
          </h2>
        </div>
        <p className="text-right text-base font-extrabold text-navy">{formatWon(job.fee)}원</p>
      </div>
      <p className="mt-2 text-sm text-mute">{formatVisit(job.visit_at)}</p>
      <p className="mt-2 line-clamp-2 text-sm leading-6 text-ink">{job.description}</p>
      <p className="mt-3 text-xs font-semibold text-mute">
        {job.completed_at ? "작업 완료" : jobStatusLabel(job.status)}
      </p>
    </Link>
  );
}
