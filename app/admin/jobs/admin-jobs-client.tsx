"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminJobDeleteButton } from "@/components/admin-job-delete-button";
import { Notice, StatusPill, inputClass } from "@/components/ui";
import type { AdminJobRow } from "@/lib/data";
import { formatDateDot, formatWon, shortSido } from "@/lib/format";

type StatusFilter = "all" | "open" | "matched" | "completed";

function effectiveStatus(job: AdminJobRow) {
  return job.completedAt ? "completed" : job.status;
}

export function AdminJobsClient({ jobs }: { jobs: AdminJobRow[] }) {
  const router = useRouter();
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (removedIds.has(job.id)) return false;
      const st = effectiveStatus(job);
      if (filter !== "all" && st !== filter) return false;
      if (!q) return true;
      return [job.requesterLabel, job.workerLabel ?? "", job.sido, job.sigungu, job.workType, job.description]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [jobs, removedIds, filter, query]);

  return (
    <div className="space-y-3 px-4 py-4">
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      <div className="space-y-2 rounded-xl border border-[#e3eaf0] bg-white p-2.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
        <div className="grid grid-cols-4 gap-1 text-xs font-bold">
          {(
            [
              ["all", "전체"],
              ["open", "요청중"],
              ["matched", "진행중"],
              ["completed", "작업완료"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`h-9 rounded-lg transition-colors ${
                filter === value ? "bg-[#092044] text-white" : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="업체명·지역·의뢰유형·내용 검색"
          className={inputClass}
        />
      </div>

      <p className="px-1 text-[11.5px] text-[#5c6d7e]">총 {visible.length}건</p>

      {visible.length === 0 ? <Notice>표시할 의뢰가 없습니다.</Notice> : null}

      <div className="space-y-2">
        {visible.map((job) => {
          const regionText = `${shortSido(job.sido)} ${job.sigungu}`;
          return (
            <article
              key={job.id}
              className="flex items-start justify-between gap-2 rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-2.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
            >
              <Link href={`/jobs/${job.id}`} prefetch className="min-w-0 flex-1 space-y-1 active:opacity-80">
                <div className="flex items-center gap-x-1.5 leading-tight">
                  <span className="min-w-0 shrink truncate text-[13.5px] font-bold text-[#092044]">{job.requesterLabel}</span>
                  <span className="shrink-0 text-[#cbd5e1]" aria-hidden="true">·</span>
                  <span className="min-w-0 shrink-[2] truncate text-xs font-medium text-[#475569]">{regionText}</span>
                </div>
                <p className="truncate text-[11px] text-[#5c6d7e]">{job.description}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="inline-flex items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
                    {job.workType}
                  </span>
                  <StatusPill status={effectiveStatus(job)} compact />
                  {job.workerLabel ? (
                    <span className="truncate text-[10.5px] font-semibold text-[#946c0a]">작업업체:{job.workerLabel}</span>
                  ) : null}
                </div>
              </Link>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <span className="text-[10px] font-medium text-[#94a3b8]">{formatDateDot(job.createdAt)}</span>
                <span className="text-sm font-extrabold tabular-nums text-[#092044]">{formatWon(job.fee)}원</span>
                <AdminJobDeleteButton
                  jobId={job.id}
                  jobLabel={`${job.requesterLabel} · ${regionText} · ${job.workType}`}
                  onDeleted={() => {
                    setRemovedIds((prev) => new Set(prev).add(job.id));
                    setNotice("의뢰를 영구삭제했습니다.");
                    router.refresh();
                  }}
                />
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
