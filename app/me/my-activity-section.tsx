"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { effectiveJobStatus } from "@/components/home-sections";
import { JobCard } from "@/components/job-card";
import type { JobSummary } from "@/lib/types";

type ActivityTab = "requested" | "worked";
type CompactStatusFilter = "active" | "completed";

export function MyActivitySection({
  requestedJobs,
  workedJobs,
  currentUserId,
}: {
  requestedJobs: JobSummary[];
  workedJobs: JobSummary[];
  currentUserId: string;
}) {
  const [tab, setTab] = useState<ActivityTab>("requested");
  const [statusFilter, setStatusFilter] = useState<CompactStatusFilter>("active");
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());

  const cleanRequested = useMemo(
    () =>
      removedIds.size > 0
        ? requestedJobs.filter((job) => !removedIds.has(job.id))
        : requestedJobs,
    [requestedJobs, removedIds],
  );

  const cleanWorked = useMemo(
    () =>
      removedIds.size > 0
        ? workedJobs.filter((job) => !removedIds.has(job.id))
        : workedJobs,
    [workedJobs, removedIds],
  );

  const sourceJobs = tab === "requested" ? cleanRequested : cleanWorked;

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    for (const job of sourceJobs) {
      const st = effectiveJobStatus(job);
      if (st === "completed") completed += 1;
      else if (st === "open" || st === "matched") active += 1;
    }
    return { active, completed };
  }, [sourceJobs]);

  const filtered = useMemo(() => {
    return sourceJobs.filter((job) => {
      const st = effectiveJobStatus(job);
      if (statusFilter === "completed") return st === "completed";
      return st === "open" || st === "matched";
    });
  }, [sourceJobs, statusFilter]);

  const previewItems = filtered.slice(0, 10);

  return (
    <section className="rounded-2xl border border-[#e3eaf0] bg-white p-4 shadow-[0_2px_10px_rgba(9,32,68,0.04)] sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
          내 의뢰 · 작업 진행 내역
        </h3>
        <Link
          href={tab === "requested" ? "/jobs?tab=requested" : "/jobs?tab=worked"}
          prefetch
          className="text-xs font-bold text-[#092044] underline decoration-[#c89516] underline-offset-4"
        >
          전체 보기 ({sourceJobs.length})
        </Link>
      </div>

      {/* 상단 탭: 1) 내가 의뢰한 건 / 2) 내가 작업 진행한 건 */}
      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] p-1">
        <button
          type="button"
          onClick={() => {
            setTab("requested");
            setStatusFilter("active");
          }}
          className={`flex h-9 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
            tab === "requested"
              ? "bg-[#092044] text-white shadow-xs"
              : "text-[#5c6d7e] hover:text-[#092044]"
          }`}
        >
          내가 의뢰한 건 ({cleanRequested.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("worked");
            setStatusFilter("active");
          }}
          className={`flex h-9 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
            tab === "worked"
              ? "bg-[#092044] text-white shadow-xs"
              : "text-[#5c6d7e] hover:text-[#092044]"
          }`}
        >
          내가 작업 진행한 건 ({cleanWorked.length})
        </button>
      </div>

      {/* 상태 토글: 기본 요청중·진행중 / 선택 시 작업완료 */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter("active")}
            className={`h-7 rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
              statusFilter === "active"
                ? "bg-[#092044] text-white"
                : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
            }`}
          >
            요청·진행 ({counts.active})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("completed")}
            className={`h-7 rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
              statusFilter === "completed"
                ? "bg-slate-600 text-white"
                : "border border-[#dfe6ee] bg-[#f8fafc] text-[#5c6d7e]"
            }`}
          >
            작업완료 ({counts.completed})
          </button>
        </div>

        {tab === "requested" ? (
          <span className="text-[11px] font-medium text-[#5c6d7e]">
            요청중 건 취소 시 완전 삭제
          </span>
        ) : null}
      </div>

      <div className="mt-3 space-y-2">
        {previewItems.length === 0 ? (
          <div className="rounded-xl border border-[#eef2f6] bg-[#f8fafc] px-4 py-6 text-center text-xs font-medium text-[#5c6d7e]">
            {statusFilter === "completed"
              ? tab === "requested"
                ? "완료된 내 의뢰 내역이 없습니다."
                : "완료된 내 작업 진행 내역이 없습니다."
              : tab === "requested"
                ? "현재 요청중·진행중인 내 의뢰 내역이 없습니다."
                : "현재 작업희망 또는 매칭되어 진행중인 작업 내역이 없습니다."}
          </div>
        ) : (
          previewItems.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              mode={tab === "requested" ? "requested" : "worked"}
              currentUserId={currentUserId}
              onDeleted={(deletedId) => {
                setRemovedIds((prev) => {
                  const next = new Set(prev);
                  next.add(deletedId);
                  return next;
                });
              }}
            />
          ))
        )}
      </div>

      {filtered.length > previewItems.length ? (
        <Link
          href={tab === "requested" ? "/jobs?tab=requested" : "/jobs?tab=worked"}
          prefetch
          className="mt-3 flex h-10 items-center justify-center rounded-xl border border-[#dfe6ee] bg-[#f8fafc] text-xs font-bold text-[#092044] active:bg-slate-100"
        >
          전체 {filtered.length}건 페이지에서 보기
        </Link>
      ) : null}
    </section>
  );
}
