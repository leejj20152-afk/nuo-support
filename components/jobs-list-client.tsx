"use client";

import { useMemo, useRef, useState } from "react";
import { effectiveJobStatus, type JobStatusFilter } from "@/components/home-sections";
import { JobCard, type JobCardMode } from "@/components/job-card";
import { Notice } from "@/components/ui";
import { JOB_LIST_PAGE_SIZE } from "@/lib/retention";
import type { JobSummary } from "@/lib/types";

export function JobsListClient({
  jobs,
  mode,
  currentUserId,
}: {
  jobs: JobSummary[];
  mode: JobCardMode;
  currentUserId?: string | null;
}) {
  const listTopRef = useRef<HTMLDivElement>(null);
  const [statusFilter, setStatusFilter] = useState<JobStatusFilter>("active");
  const [page, setPage] = useState(1);
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());

  const visibleJobs = useMemo(
    () => (removedIds.size > 0 ? jobs.filter((job) => !removedIds.has(job.id)) : jobs),
    [jobs, removedIds],
  );

  const counts = useMemo(() => {
    let open = 0;
    let matched = 0;
    let completed = 0;
    for (const job of visibleJobs) {
      const st = effectiveJobStatus(job);
      if (st === "open") open += 1;
      else if (st === "matched") matched += 1;
      else if (st === "completed") completed += 1;
    }
    return { active: open + matched, open, matched, completed };
  }, [visibleJobs]);

  const filteredJobs = useMemo(() => {
    return visibleJobs.filter((job) => {
      const st = effectiveJobStatus(job);
      if (statusFilter === "active") return st === "open" || st === "matched";
      if (statusFilter === "open") return st === "open";
      if (statusFilter === "matched") return st === "matched";
      return st === "completed";
    });
  }, [visibleJobs, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / JOB_LIST_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * JOB_LIST_PAGE_SIZE;
  const pageJobs = filteredJobs.slice(startIdx, startIdx + JOB_LIST_PAGE_SIZE);
  const hasPrev = safePage > 1;
  const hasNext = safePage < totalPages;

  function movePage(nextPage: number) {
    setPage(nextPage);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const emptyMessage =
    statusFilter === "completed"
      ? mode === "requested"
        ? "내가 의뢰한 건 중 작업완료 처리된 내역이 없습니다."
        : mode === "worked"
          ? "내가 작업 진행한 건 중 작업완료 처리된 내역이 없습니다."
          : "완료 처리된 의뢰가 없습니다."
      : mode === "requested"
        ? "현재 요청중이거나 진행중인 '내가 의뢰한 건'이 없습니다."
        : mode === "worked"
          ? "현재 작업희망 신청 또는 매칭되어 진행중인 '내가 작업 진행한 건'이 없습니다."
          : "내 활동 지역에 요청중·진행중 의뢰가 없습니다.";

  return (
    <div ref={listTopRef} className="space-y-2.5">
      {/* 상태 필터: 기본 요청중·진행중만 노출, 작업완료는 선택 시 노출 */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#e3eaf0] bg-white p-2 shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
        {(
          [
            ["active", `요청·진행 (${counts.active})`],
            ["open", `요청중 (${counts.open})`],
            ["matched", `진행중 (${counts.matched})`],
            ["completed", `작업완료 (${counts.completed})`],
          ] as const
        ).map(([value, label]) => {
          const active = statusFilter === value;
          return (
            <button
              key={value}
              type="button"
              onClick={() => {
                setStatusFilter(value);
                setPage(1);
              }}
              className={`h-8 rounded-lg px-2.5 text-[11.5px] font-bold transition-colors ${
                active
                  ? value === "completed"
                    ? "bg-slate-600 text-white"
                    : "bg-[#092044] text-white"
                  : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e] hover:text-[#092044]"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {mode === "requested" ? (
        <p className="px-1 text-[11.5px] leading-4 text-[#5c6d7e]">
          요청중 상태의 의뢰는 우측 <strong className="font-bold text-[#b42318]">취소</strong> 버튼으로 앱에서 완전히 삭제할 수 있습니다.
        </p>
      ) : null}

      {filteredJobs.length === 0 ? (
        <Notice>{emptyMessage}</Notice>
      ) : (
        <>
          <div className="space-y-2">
            {pageJobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                mode={mode}
                currentUserId={currentUserId}
                onDeleted={(deletedId) => {
                  setRemovedIds((prev) => {
                    const next = new Set(prev);
                    next.add(deletedId);
                    return next;
                  });
                }}
              />
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => movePage(safePage - 1)}
                className="flex h-11 min-w-[5.5rem] items-center justify-center rounded-xl border border-[#dfe6ee] bg-white px-4 text-sm font-bold text-[#092044] transition active:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-40"
              >
                이전
              </button>

              <span className="text-xs font-bold tabular-nums text-[#5c6d7e]">
                {safePage} / {totalPages} 페이지
              </span>

              <button
                type="button"
                disabled={!hasNext}
                onClick={() => movePage(safePage + 1)}
                className="flex h-11 min-w-[5.5rem] items-center justify-center rounded-xl bg-[#092044] px-5 text-sm font-extrabold text-white shadow-[0_2px_8px_rgba(9,32,68,0.12)] transition active:bg-[#123163] disabled:cursor-not-allowed disabled:bg-[#092044]/35"
              >
                다음
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
