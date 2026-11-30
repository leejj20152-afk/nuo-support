"use client";

import Link from "next/link";
import { useState } from "react";
import { ApprovalGate } from "@/components/approval-gate";
import { JobCard } from "@/components/job-card";
import { Notice } from "@/components/ui";
import { SIDO_ORDER, type Sido } from "@/lib/regions";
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

export function HomeJobsSection({
  jobs,
  error,
  memberStatus,
  isAdmin,
}: {
  jobs: JobSummary[];
  error: string | null;
  memberStatus: MemberStatus | null;
  isAdmin: boolean;
}) {
  const [selectedSido, setSelectedSido] = useState<"" | Sido>("");

  const approved = memberStatus === "approved" || isAdmin;
  const filteredJobs = selectedSido
    ? jobs.filter(
        (job) => job.sido === selectedSido || job.sido === SIDO_LABELS[selectedSido],
      )
    : jobs;

  return (
    <section aria-label="전체 의뢰 목록" className="space-y-3">
      {/* 2번 영역 상단 헤더: 좌측 '전체 의뢰' + 우측 광역시·도 선택 셀렉트 박스 */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#e3eaf0] bg-white px-4 py-3 shadow-[0_1px_6px_rgba(9,32,68,0.03)]">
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
            onChange={(event) => setSelectedSido(event.target.value as "" | Sido)}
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

      {/* 의뢰 목록 본문 */}
      {error ? <Notice tone="danger">의뢰 목록을 불러오지 못했습니다.</Notice> : null}

      {!error && !approved && jobs.length === 0 ? (
        <ApprovalGate status={memberStatus} />
      ) : null}

      {!error && (approved || jobs.length > 0) && filteredJobs.length === 0 ? (
        <div className="rounded-2xl border border-[#e3eaf0] bg-white px-5 py-8 text-center shadow-[0_1px_4px_rgba(9,32,68,0.03)]">
          <p className="text-sm font-bold text-[#092044]">
            {selectedSido
              ? `${SIDO_LABELS[selectedSido]} 지역에 등록된 의뢰가 없습니다.`
              : "현재 등록된 현장 의뢰가 없습니다."}
          </p>
          <p className="mt-1 text-xs leading-5 text-[#5c6d7e]">
            {selectedSido
              ? "다른 광역시·도를 선택하거나 전체 지역으로 확인해 보세요."
              : "새 현장 출동이 필요하면 의뢰를 등록해 보세요."}
          </p>
          <div className="mt-4 flex justify-center">
            {selectedSido ? (
              <button
                type="button"
                onClick={() => setSelectedSido("")}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-4 text-xs font-bold text-[#092044] active:bg-slate-100"
              >
                전체 지역 보기
              </button>
            ) : approved ? (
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

      {!error && filteredJobs.length > 0 ? (
        <div className="space-y-3">
          {filteredJobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
