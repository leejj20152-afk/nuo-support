"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { applyForJob, deleteRequesterJob } from "@/app/actions/jobs";
import { ApplicantSelectionList } from "@/components/applicant-selection-list";
import { JobRatingCard } from "@/components/job-rating-card";
import { WorkerRatingBadge } from "@/components/star-rating";
import { ConfirmModal, Modal, StatusPill } from "@/components/ui";
import { formatDateDot, formatWon, shortSido } from "@/lib/format";
import { getRatingEligibility } from "@/lib/kst";
import { formatStars5, score10ToStars5 } from "@/lib/rating-utils";
import type { JobSummary } from "@/lib/types";

export type JobCardMode = "browse" | "requested" | "worked";

export function JobCard({
  job,
  currentUserId,
  mode = "browse",
  onDeleted,
}: {
  job: JobSummary;
  currentUserId?: string | null;
  mode?: JobCardMode;
  onDeleted?: (jobId: string) => void;
}) {
  const router = useRouter();
  const [applied, setApplied] = useState(Boolean(job.has_applied));
  const [deleted, setDeleted] = useState(false);
  const [showApplicants, setShowApplicants] = useState(
    mode === "requested" && (job.applicants?.length ?? 0) > 0,
  );
  const [showRatingForm, setShowRatingForm] = useState(false);
  const [alertModal, setAlertModal] = useState<{ title: string; body: string } | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [pendingApply, startApplyTransition] = useTransition();
  const [pendingCancel, startCancelTransition] = useTransition();

  if (deleted) return null;

  const displayStatus = job.completed_at ? "completed" : job.status;
  const requesterName = job.requester_label?.trim() || "회원사";
  const regionText = `${shortSido(job.sido)} ${job.sigungu}`;
  const matchedCompany = job.matched_profile_id ? job.matched_worker_label?.trim() || null : null;
  const isOwner = Boolean(
    job.is_requester ||
      (currentUserId && job.requester_id && job.requester_id === currentUserId),
  );

  const showApplyButton = mode === "browse" && displayStatus === "open";
  const showRequesterCancel =
    (mode === "requested" || (mode === "browse" && isOwner)) && displayStatus === "open";
  const showMatchedCancelPolicy = mode === "requested" && displayStatus === "matched";

  const hasRequesterApplicantsList =
    isOwner && displayStatus === "open" && Array.isArray(job.applicants);
  const pendingApplicantList = hasRequesterApplicantsList
    ? (job.applicants ?? []).filter((a) => a.status === "pending")
    : [];

  const ratingEligibility =
    mode === "requested" && isOwner && displayStatus === "completed" && job.completed_at
      ? getRatingEligibility(job.completed_at)
      : null;

  function handleApplyClick() {
    if (isOwner) {
      setAlertModal({
        title: "작업희망 불가 안내",
        body: "의뢰자는 작업을 희망할 수 없습니다.",
      });
      return;
    }

    if (applied) return;

    startApplyTransition(async () => {
      const result = await applyForJob(job.id);
      if (!result.ok) {
        if (result.code === "requester_cannot_apply") {
          setAlertModal({
            title: "작업희망 불가 안내",
            body: "의뢰자는 작업을 희망할 수 없습니다.",
          });
          return;
        }
        setAlertModal({
          title: "안내",
          body: result.message,
        });
        return;
      }

      setApplied(true);
      router.refresh();
    });
  }

  function handleConfirmDelete() {
    startCancelTransition(async () => {
      const result = await deleteRequesterJob(job.id);
      if (!result.ok) {
        setConfirmCancelOpen(false);
        setAlertModal({
          title: "취소 불가 안내",
          body: result.message,
        });
        return;
      }

      setConfirmCancelOpen(false);
      setDeleted(true);
      onDeleted?.(job.id);
      router.refresh();
    });
  }

  return (
    <>
      <article className="overflow-hidden rounded-xl border border-[#e3eaf0] bg-white shadow-[0_1px_4px_rgba(9,32,68,0.03)] transition hover:border-[#cbd5e1]">
        <div className="flex items-start justify-between gap-2 px-3.5 py-2.5">
          {/* 좌측 정보 영역: 클릭 시 의뢰 상세 화면 이동 */}
          <Link
            href={`/jobs/${job.id}`}
            prefetch
            className="min-w-0 flex-1 space-y-1 py-0.5 active:opacity-80"
          >
            <div className="flex items-center gap-x-1.5 leading-tight">
              <span className="min-w-0 shrink truncate text-[13.5px] font-bold text-[#092044]">
                {requesterName}
              </span>
              <span className="shrink-0 text-[#cbd5e1]" aria-hidden="true">
                ·
              </span>
              <span className="min-w-0 shrink-[2] truncate text-xs font-medium text-[#475569]">
                {regionText}
              </span>
            </div>

            <p className="truncate text-[11px] font-normal text-[#5c6d7e]">
              {job.description}
            </p>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex shrink-0 items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
                {job.work_type}
              </span>
              <StatusPill status={displayStatus} compact />
              {isOwner && displayStatus === "open" && (job.applicant_count ?? 0) > 0 ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-[#c89516]/50 bg-[#fdf8ed] px-2 py-0.5 text-[10.5px] font-extrabold leading-none text-[#092044]">
                  희망 {job.applicant_count}명
                </span>
              ) : null}
              {mode === "worked" && job.my_role_label ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-[#dfe6ee] bg-[#f8fafc] px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-[#475569]">
                  {job.my_role_label}
                </span>
              ) : null}
              {mode === "requested" && displayStatus === "completed" && typeof job.rating_score === "number" ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-[#e7d6aa] bg-[#fdfaf2] px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-[#946c0a]">
                  ★ {formatStars5(score10ToStars5(job.rating_score))} 평가완료
                </span>
              ) : null}
            </div>
          </Link>

          {/* 우측 액션 영역 (최상단 날짜 + 하단 금액/버튼) */}
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="whitespace-nowrap text-[10px] font-medium text-[#94a3b8]">
            {job.created_at ? formatDateDot(job.created_at) : "-"}
          </span>
          <div className="flex items-center gap-2 pl-1">
            <Link
              href={`/jobs/${job.id}`}
              prefetch
              className="flex flex-col items-end active:opacity-80"
            >
              <p className="whitespace-nowrap text-sm font-extrabold tracking-tight tabular-nums text-[#092044]">
                {formatWon(job.fee)}원
              </p>
              {matchedCompany ? (
                <p
                  className="max-w-[7.5rem] truncate text-[10.5px] font-semibold leading-tight text-[#946c0a]"
                  title={`작업업체:${matchedCompany}`}
                >
                  작업업체:{matchedCompany}
                </p>
              ) : null}
            </Link>

            {hasRequesterApplicantsList && pendingApplicantList.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowApplicants((prev) => !prev)}
                className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg border border-[#c89516] bg-[#fdf8ed] px-2 text-[11px] font-extrabold text-[#092044] transition hover:bg-[#f8edd4]"
              >
                {showApplicants ? "지원자 닫기" : `지원자 ${pendingApplicantList.length}명`}
              </button>
            ) : isOwner && displayStatus === "open" && (job.applicant_count ?? 0) > 0 ? (
              <Link
                href={`/jobs/${job.id}`}
                className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg border border-[#c89516] bg-[#fdf8ed] px-2 text-[11px] font-extrabold text-[#092044] transition hover:bg-[#f8edd4]"
              >
                지원자 {job.applicant_count}명
              </Link>
            ) : null}

            {mode === "requested" &&
            isOwner &&
            displayStatus === "completed" &&
            typeof job.rating_score !== "number" ? (
              <button
                type="button"
                onClick={() => setShowRatingForm((prev) => !prev)}
                className={`inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg px-2 text-[11px] font-bold transition ${
                  ratingEligibility?.canRate
                    ? "bg-[#092044] text-white"
                    : "border border-[#e7d6aa] bg-[#fdfaf2] text-[#946c0a]"
                }`}
              >
                {ratingEligibility?.canRate ? "별점평가" : "익일12시평가"}
              </button>
            ) : null}

            {(showApplyButton || showRequesterCancel || showMatchedCancelPolicy) ? (
              <div className="flex items-center gap-1">
                {showRequesterCancel ? (
                  <button
                    type="button"
                    disabled={pendingCancel}
                    onClick={() => setConfirmCancelOpen(true)}
                    className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg border border-[#f1c4c0] bg-[#fef5f4] px-2 text-[11px] font-bold text-[#b42318] transition hover:bg-[#fde8e6] active:scale-[0.98] disabled:opacity-50"
                  >
                    취소
                  </button>
                ) : null}

                {showMatchedCancelPolicy ? (
                  <button
                    type="button"
                    onClick={() =>
                      setAlertModal({
                        title: "진행중 의뢰 취소 정책 안내",
                        body: "작업자와 매칭이 완료되어 '진행중'인 의뢰는 앱에서 일방 삭제할 수 없습니다. 의뢰 상세 화면의 연락처로 작업자와 먼저 협의해 주세요.",
                      })
                    }
                    className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2 text-[10.5px] font-semibold text-slate-500"
                  >
                    취소불가
                  </button>
                ) : null}

                {showApplyButton ? (
                  applied && !isOwner ? (
                    <span className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg border border-[#bfe3dc] bg-[#f2fbf9] px-2.5 text-[11px] font-bold text-[#0f6b63]">
                      희망완료
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingApply}
                      onClick={handleApplyClick}
                      className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-lg bg-[#092044] px-2.5 text-[11px] font-bold text-white shadow-[0_1px_3px_rgba(9,32,68,0.12)] transition active:scale-[0.98] active:bg-[#123163] disabled:opacity-50"
                    >
                      {pendingApply ? "처리중" : "작업희망"}
                    </button>
                  )
                ) : null}
              </div>
            ) : null}
          </div>
          </div>
        </div>

        {/* '내 의뢰' 매칭 완료/작업 완료 건: 매칭 작업자 별점 및 수행 건수 소형 병기 요약 바 */}
        {mode === "requested" &&
        isOwner &&
        (displayStatus === "matched" || displayStatus === "completed") &&
        job.matched_profile_id ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2f6] bg-[#fafbfd] px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[11.5px] font-bold text-[#092044]">
                매칭 작업자: {job.matched_worker_label ?? "작업자"}
              </span>
              <WorkerRatingBadge
                stats={job.matched_worker_stats}
                size="xs"
                showCumulative={false}
              />
            </div>
            <Link
              href={`/jobs/${job.id}/worker`}
              prefetch
              className="text-[11px] font-extrabold text-[#092044] underline decoration-[#c89516] underline-offset-2"
            >
              작업자 프로필 보기
            </Link>
          </div>
        ) : null}

        {/* '내 의뢰' 요청중(매칭 전) 건: 별점순 작업희망자 1회성 선택 리스트 */}
        {hasRequesterApplicantsList && showApplicants && pendingApplicantList.length > 0 ? (
          <div className="border-t border-[#e5ebf1] bg-white px-3.5 py-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="border-l-2 border-[#c89516] pl-2 text-[11.5px] font-extrabold text-[#092044]">
                작업희망자 선택 리스트 (별점 높은 순 · {pendingApplicantList.length}명)
              </p>
              <span className="text-[10.5px] font-medium text-[#64748b]">
                매칭 확정 시 종료
              </span>
            </div>
            <ApplicantSelectionList
              jobId={job.id}
              applicants={pendingApplicantList}
              compact
            />
          </div>
        ) : null}

        {/* '내 의뢰' 작업완료 건 인라인 별점 평가 패널 */}
        {mode === "requested" && isOwner && displayStatus === "completed" && showRatingForm ? (
          <div className="border-t border-[#e5ebf1] bg-[#f8fafc] p-3">
            <JobRatingCard
              jobId={job.id}
              completedAt={job.completed_at ?? null}
              isRequester
              workerLabel={job.matched_worker_label}
              initialScore={job.rating_score ?? null}
              initialRatedAt={job.rated_at ?? null}
              compact
            />
          </div>
        ) : null}
      </article>

      {alertModal ? (
        <Modal
          title={alertModal.title}
          body={alertModal.body}
          actionLabel="확인"
          onClose={() => setAlertModal(null)}
        />
      ) : null}

      {confirmCancelOpen ? (
        <ConfirmModal
          title="의뢰 취소 확인"
          body={"의뢰를 취소하면 앱에서 완전히 삭제됩니다. 취소하시겠습니까?\n(이미 발송 완료된 알림톡 포인트 정산 기록은 유지됩니다.)"}
          confirmLabel="의뢰 취소 · 삭제"
          cancelLabel="유지하기"
          danger
          pending={pendingCancel}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmCancelOpen(false)}
        />
      ) : null}
    </>
  );
}
