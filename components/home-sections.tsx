"use client";

import { useMemo, useRef, useState } from "react";
import { ApprovalGate } from "@/components/approval-gate";
import { JobCard } from "@/components/job-card";
import { Notice } from "@/components/ui";
import { formatPhone, shortSido } from "@/lib/format";
import { formatScore10 } from "@/lib/rating-utils";
import { SIDO_ORDER, type Sido } from "@/lib/regions";
import { JOB_LIST_PAGE_SIZE } from "@/lib/retention";
import type { JobSummary, MemberStatus } from "@/lib/types";
import { compareWorkerRankBy, type WorkerRankEntry, type WorkerRankSort } from "@/lib/worker-rank-utils";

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

const RANK_PREVIEW_COUNT = 10;

function rankBadgeClass(rank: number) {
  if (rank === 1) return "bg-[#c89516] text-white";
  if (rank === 2) return "bg-[#94a3b8] text-white";
  if (rank === 3) return "bg-[#b87333] text-white";
  return "bg-[#f1f5f9] text-[#475569]";
}

function rankInitial(label: string) {
  const trimmed = label.trim();
  return trimmed ? trimmed.slice(0, 1) : "업";
}

function RankLogoThumb({ label, logoUrl }: { label: string; logoUrl: string | null }) {
  const [failed, setFailed] = useState(false);
  const showLogo = Boolean(logoUrl) && !failed;

  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#dfe6ee] bg-white">
      {showLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl ?? ""}
          alt={`${label} 로고`}
          className="h-full w-full object-contain p-0.5"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-[11px] font-extrabold text-[#092044]" aria-hidden="true">
          {rankInitial(label)}
        </span>
      )}
    </span>
  );
}

function RegionSelectChevron() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[#5c6d7e]"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function HomeJobsSection({
  jobs,
  error,
  memberStatus,
  isAdmin,
  currentUserId,
  rankings,
  rankingError,
}: {
  jobs: JobSummary[];
  error: string | null;
  memberStatus: MemberStatus | null;
  isAdmin: boolean;
  currentUserId?: string | null;
  rankings: WorkerRankEntry[];
  rankingError: string | null;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [view, setView] = useState<"jobs" | "rank">("jobs");
  const [selectedSido, setSelectedSido] = useState<"" | Sido>("");
  const [rankSido, setRankSido] = useState<"" | Sido>("");
  const [rankSort, setRankSort] = useState<WorkerRankSort>("total");
  const [rankExpanded, setRankExpanded] = useState(false);
  const [statusFilter, setStatusFilter] = useState<Exclude<JobStatusFilter, "completed">>("active");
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
    for (const job of regionFiltered) {
      const st = effectiveJobStatus(job);
      if (st === "open") open += 1;
      else if (st === "matched") matched += 1;
    }
    return { active: open + matched, open, matched };
  }, [regionFiltered]);

  const filteredJobs = useMemo(() => {
    return regionFiltered.filter((job) => {
      const st = effectiveJobStatus(job);
      if (statusFilter === "open") return st === "open";
      if (statusFilter === "matched") return st === "matched";
      return st === "open" || st === "matched";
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

  const filteredRankings = useMemo(() => {
    const scoped = rankSido
      ? rankings.filter((worker) => worker.regions.includes(rankSido) || worker.regions.includes(SIDO_LABELS[rankSido]))
      : rankings;
    return [...scoped].sort((a, b) => compareWorkerRankBy(a, b, rankSort));
  }, [rankings, rankSido, rankSort]);

  const visibleRankings = rankExpanded ? filteredRankings : filteredRankings.slice(0, RANK_PREVIEW_COUNT);

  return (
    <section ref={sectionRef} aria-label="전체 의뢰 목록" className="space-y-2.5 pb-2">
      <div className="space-y-2 rounded-2xl border border-[#e3eaf0] bg-white px-2.5 py-2 shadow-[0_1px_6px_rgba(9,32,68,0.03)] sm:px-3">
        <div className="grid grid-cols-3 items-center gap-1.5">
          <div className="contents" role="tablist" aria-label="홈 목록 전환">
            <button
              type="button"
              role="tab"
              aria-selected={view === "jobs"}
              onClick={() => setView("jobs")}
              className={`h-9 min-w-0 whitespace-nowrap rounded-lg px-1 text-[10px] font-extrabold transition-colors sm:text-xs ${
                view === "jobs" ? "bg-[#092044] text-white" : "border border-[#dfe6ee] bg-white text-[#092044]"
              }`}
            >
              전체 의뢰 ({filteredJobs.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "rank"}
              onClick={() => setView("rank")}
              className={`h-9 min-w-0 whitespace-nowrap rounded-lg px-1 text-[10px] font-extrabold transition-colors sm:text-xs ${
                view === "rank" ? "bg-[#092044] text-white" : "border border-[#dfe6ee] bg-white text-[#092044]"
              }`}
            >
              ★ 작업자 순위
            </button>
          </div>
          <div className="relative min-w-0">
            <select
              aria-label={view === "rank" ? "작업자 순위 지역 선택" : "광역시·도 지역 선택"}
              value={view === "rank" ? rankSido : selectedSido}
              onChange={(event) => {
                const next = event.target.value as "" | Sido;
                if (view === "rank") {
                  setRankSido(next);
                  setRankExpanded(false);
                  return;
                }
                setSelectedSido(next);
                setPage(1);
              }}
              className="h-9 w-full min-w-0 cursor-pointer appearance-none rounded-lg border border-[#dfe6ee] bg-[#f8fafc] pl-1.5 pr-5 text-[10px] font-bold text-[#092044] outline-none transition focus:border-[#092044] focus:bg-white focus:ring-2 focus:ring-[#092044]/12 sm:pl-2 sm:text-xs"
            >
              <option value="">전체 지역</option>
              {SIDO_ORDER.map((sido) => (
                <option key={sido} value={sido}>
                  {SIDO_LABELS[sido]}
                </option>
              ))}
            </select>
            <RegionSelectChevron />
          </div>
        </div>

        {view === "jobs" ? (
          <div className="grid grid-cols-3 gap-1.5 border-t border-[#eef2f6] pt-2">
            {(
              [
                ["active", `요청·진행 (${counts.active})`],
                ["open", `요청중 (${counts.open})`],
                ["matched", `진행중 (${counts.matched})`],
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
                  className={`h-8 rounded-lg px-1 text-[11px] font-bold whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#092044] text-white"
                      : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e] hover:text-[#092044]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 border-t border-[#eef2f6] pt-2">
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5" role="group" aria-label="작업자 순위 정렬">
              {(
                [
                  ["total", "누적순"],
                  ["average", "평균순"],
                ] as const
              ).map(([value, label]) => {
                const active = rankSort === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setRankSort(value);
                      setRankExpanded(false);
                    }}
                    className={`h-8 whitespace-nowrap rounded-lg px-1 text-[11px] font-extrabold transition-colors ${
                      active
                        ? "bg-[#092044] text-white"
                        : "border border-[#dfe6ee] bg-white text-[#092044]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="shrink-0 whitespace-nowrap text-[11px] font-extrabold tabular-nums text-[#092044]">
              {filteredRankings.length}명
            </p>
          </div>
        )}
      </div>

      {view === "rank" ? (
        rankingError ? (
          <Notice tone="danger">작업자 순위를 불러오지 못했습니다.</Notice>
        ) : filteredRankings.length === 0 ? (
          <div className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-8 text-center shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
            <p className="text-sm font-bold text-[#092044]">
              선택한 지역에 아직 별점 평가가 등록된 작업자가 없습니다.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {visibleRankings.map((worker, index) => {
              const rank = index + 1;
              const shownRegions = worker.regions.slice(0, 2);
              const extraRegions = worker.regions.length - shownRegions.length;
              const phoneDigits = worker.phone?.replace(/\D/g, "") ?? "";
              return (
                <article
                  key={worker.id}
                  className="flex items-center gap-1.5 rounded-xl border border-[#e3eaf0] bg-white px-2 py-1.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)]"
                >
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${rankBadgeClass(rank)}`}
                  >
                    {rank}
                  </span>
                  <RankLogoThumb label={worker.label} logoUrl={worker.logoUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1">
                      {shownRegions.map((sido) => (
                        <span
                          key={sido}
                          className="shrink-0 rounded-full bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] font-bold text-[#475569]"
                        >
                          {shortSido(sido)}
                        </span>
                      ))}
                      {extraRegions > 0 ? (
                        <span className="shrink-0 text-[10px] font-bold text-[#64748b]">+{extraRegions}</span>
                      ) : null}
                      <p className="min-w-0 truncate text-xs font-extrabold text-[#092044]">{worker.label}</p>
                    </div>
                    {phoneDigits ? (
                      <a
                        href={`tel:${phoneDigits}`}
                        className="mt-px inline-flex max-w-full items-center gap-0.5 whitespace-nowrap text-[10px] font-bold tabular-nums text-[#092044]"
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          className="shrink-0"
                        >
                          <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.5-1.1a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6A2 2 0 0 1 22 16.9z" />
                        </svg>
                        {formatPhone(phoneDigits)}
                      </a>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-extrabold tabular-nums text-[#092044]">
                      {rankSort === "average"
                        ? `★ ${worker.averageScore10.toFixed(1)}/10`
                        : `★ ${formatScore10(worker.totalScore)}점`}
                    </p>
                    <p className="mt-px max-w-[8.5rem] text-right text-[10px] font-medium leading-3 tabular-nums text-[#64748b]">
                      {rankSort === "average"
                        ? `누적 ${formatScore10(worker.totalScore)}점 · 평가 ${worker.ratingCount} · 완료 ${worker.completedCount}`
                        : `평균 ${worker.averageScore10.toFixed(1)}/10 · 평가 ${worker.ratingCount} · 완료 ${worker.completedCount}`}
                    </p>
                  </div>
                </article>
              );
            })}
            {filteredRankings.length > RANK_PREVIEW_COUNT ? (
              <button
                type="button"
                onClick={() => setRankExpanded((prev) => !prev)}
                className="flex h-10 w-full items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-xs font-bold text-[#092044] active:bg-[#f8fafc]"
              >
                {rankExpanded ? "접기" : `더보기 (${filteredRankings.length - RANK_PREVIEW_COUNT}명)`}
              </button>
            ) : null}
          </div>
        )
      ) : null}

      {view === "jobs" && error ? <Notice tone="danger">의뢰 목록을 불러오지 못했습니다.</Notice> : null}

      {view === "jobs" && !error && !approved && jobs.length === 0 ? (
        <ApprovalGate status={memberStatus} />
      ) : null}

      {view === "jobs" && !error && (approved || jobs.length > 0) && filteredJobs.length === 0 ? (
        <div className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-8 text-center shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          <p className="text-sm font-bold text-[#092044]">
            {selectedSido
              ? `${SIDO_LABELS[selectedSido]} 지역에 표시할 의뢰가 없습니다.`
              : "현재 표시할 의뢰가 없습니다."}
          </p>
          {selectedSido ? (
            <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
              다른 광역시·도를 선택하거나 전체 지역으로 확인해 보세요.
            </p>
          ) : null}
          {statusFilter !== "active" || selectedSido ? (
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
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "jobs" && !error && pageJobs.length > 0 ? (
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
