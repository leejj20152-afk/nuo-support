"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ApprovalGate } from "@/components/approval-gate";
import { JobCard } from "@/components/job-card";
import { Notice } from "@/components/ui";
import { SIDO_ORDER, type Sido } from "@/lib/regions";
import { JOB_LIST_PAGE_SIZE } from "@/lib/retention";
import type { JobSummary, MemberStatus } from "@/lib/types";

const SIDO_LABELS: Record<Sido, string> = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  광주광역시: "광주",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원특별자치도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전북특별자치도: "전북",
  전라남도: "전남",
  경상북도: "경북",
  경상남도: "경남",
  제주특별자치도: "제주",
};

export type JobStatusFilter = "active" | "open" | "matched" | "completed";

export function effectiveJobStatus(job: JobSummary): "open" | "matched" | "completed" | "cancelled" {
  if (job.completed_at) return "completed";
  return job.status;
}

export function HomeJobsSection({
  jobs,
  error,
  memberStatus,
  isAdmin,
  currentUserId,
}: {
  jobs: JobSummary[];
  error: string | null;
  memberStatus: MemberStatus | null;
  isAdmin: boolean;
  currentUserId?: string | null;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [selectedSido, setSelectedSido] = useState<"" | Sido>("");
  const [statusFilter, setStatusFilter] = useState<JobStatusFilter>("active");
  const [page, setPage] = useState(1);
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());

  const approved = memberStatus === "approved" || isAdmin;

  const visibleJobs = useMemo(
    () => (removedIds.size > 0 ? jobs.filter((job) => !removedIds.has(job.id)) : jobs),
    [jobs, removedIds],
  );

  // 1단계: 광역시·도 필터 적용
  const regionFiltered = useMemo(() => {
    if (!selectedSido) return visibleJobs;
    return visibleJobs.filter(
      (job) => job.sido === selectedSido || job.sido === SIDO_LABELS[selectedSido],
    );
  }, [visibleJobs, selectedSido]);

  // 상태별 건수 집계 (현재 선택된 지역 기준)
  const counts = useMemo(() => {
    let open = 0;
    let matched = 0;
    let completed = 0;
    for (const job of regionFiltered) {
      const st = effectiveJobStatus(job);
      if (st === "open") open += 1;
      else if (st === "matched") matched += 1;
      else if (st === "completed") completed += 1;
    }
    return { active: open + matched, open, matched, completed };
  }, [regionFiltered]);

  // 2단계: 상태 필터 적용 (기본: '요청중'·'진행중'만 노출, '작업완료'는 선택 시 노출)
  const filteredJobs = useMemo(() => {
    return regionFiltered.filter((job) => {
      const st = effectiveJobStatus(job);
      if (statusFilter === "active") return st === "open" || st === "matched";
      if (statusFilter === "open") return st === "open";
      if (statusFilter === "matched") return st === "matched";
      return st === "completed";
    });
  }, [regionFiltered, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / JOB_LIST_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * JOB_LIST_PAGE_SIZE;
  const pageJobs = filteredJobs.slice(startIdx, startIdx + JOB_LIST_PAGE_SIZE);
  const hasPrev = safePage > 1;
  const hasNext = safePage < totalPages;

  function movePage(nextPage: number) {
    setPage(nextPage);
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section ref={sectionRef} aria-label="전체 의뢰 목록" className="space-y-2.5">
      {/* 2번 영역 상단 헤더: 좌측 '전체 의뢰' + 우측 광역시·도 선택 셀렉트 박스 + 상태 필터 */}
      <div className="space-y-2.5 rounded-2xl border border-[#e3eaf0] bg-white px-4 py-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="whitespace-nowrap border-l-2 border-[#c89516] pl-2 text-sm font-extrabold text-[#092044]">
              전체 의뢰
            </h2>
            <span className="inline-flex shrink-0 items-center rounded-full border border-[#e2e8f0] bg-[#f8fafc] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#092044]">
              {filteredJobs.length}건
            </span>
          </div>

          <div className="relative shrink-0">
            <select
              aria-label="광역시·도 지역 선택"
              value={selectedSido}
              onChange={(event) => {
                setSelectedSido(event.target.value as "" | Sido);
                setPage(1);
              }}
              className="h-9 cursor-pointer appearance-none rounded-xl border border-[#dfe6ee] bg-[#f8fafc] pl-3 pr-8 text-xs font-bold text-[#092044] outline-none transition focus:border-[#092044] focus:bg-white focus:ring-2 focus:ring-[#092044]/12"
            >
              <option value="">전체 지역</option>
              {SIDO_ORDER.map((sido) => (
                <option key={sido} value={sido}>
                  {SIDO_LABELS[sido]}
                </option>
              ))}
            </select>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5c6d7e]"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </div>
        </div>

        {/* 상태 필터 바: 기본 '요청중·진행중'만 노출, '작업완료'는 선택 시 노출 */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#eef2f6] pt-2.5">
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
      </div>

      {/* 의뢰 목록 본문 */}
      {error ? <Notice tone="danger">의뢰 목록을 불러오지 못했습니다.</Notice> : null}

      {!error && !approved && jobs.length === 0 ? (
        <ApprovalGate status={memberStatus} />
      ) : null}

      {!error && (approved || jobs.length > 0) && filteredJobs.length === 0 ? (
        <div className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-8 text-center shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          <p className="text-sm font-bold text-[#092044]">
            {statusFilter === "completed"
              ? "표시할 작업완료 의뢰가 없습니다."
              : selectedSido
                ? `${SIDO_LABELS[selectedSido]} 지역에 진행·요청 중인 의뢰가 없습니다.`
                : "현재 요청중·진행중 현장 의뢰가 없습니다."}
          </p>
          <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
            {statusFilter === "completed"
              ? "작업이 완료 처리되면 이곳에서 확인할 수 있습니다."
              : selectedSido
                ? "다른 광역시·도를 선택하거나 전체 지역으로 확인해 보세요."
                : "새 현장 출동이 필요하면 의뢰를 등록해 보세요."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {statusFilter !== "active" ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("active");
                  setPage(1);
                }}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-4 text-xs font-bold text-[#092044] active:bg-slate-100"
              >
                요청·진행 목록 보기
              </button>
            ) : null}
            {selectedSido ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedSido("");
                  setPage(1);
                }}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-4 text-xs font-bold text-[#092044] active:bg-slate-100"
              >
                전체 지역 보기
              </button>
            ) : approved && statusFilter === "active" ? (
              <Link
                href="/jobs/new"
                prefetch
                className="inline-flex h-9 items-center justify-center rounded-xl bg-[#092044] px-4 text-xs font-bold text-white active:bg-[#123163]"
              >
                새 의뢰 등록
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      {!error && pageJobs.length > 0 ? (
        <>
          <div className="space-y-2">
            {pageJobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                currentUserId={currentUserId}
                mode="browse"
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

          {/* 20번째 박스 바로 아래 페이지네이션 ('이전' / 페이지 / '다음') */}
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
      ) : null}
    </section>
  );
}
