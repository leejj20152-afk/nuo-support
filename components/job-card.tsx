"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyForJob, deleteRequesterJob } from "@/app/actions/jobs";
import { ConfirmModal, Modal, StatusPill } from "@/components/ui";
import { formatWon, shortSido } from "@/lib/format";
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
  const [alertModal, setAlertModal] = useState<{ title: string; body: string } | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [pendingApply, startApplyTransition] = useTransition();
  const [pendingCancel, startCancelTransition] = useTransition();

  if (deleted) return null;

  const displayStatus = job.completed_at ? "completed" : job.status;
  const requesterName = job.requester_label?.trim() || "회원사";
  const regionText = `${shortSido(job.sido)} ${job.sigungu}`;
  const isOwner = Boolean(
    job.is_requester ||
      (currentUserId && job.requester_id && job.requester_id === currentUserId),
  );

  // '요청중' 상태일 때만 '작업희망' 버튼 노출 (내 의뢰 관리/내 작업 전용 탭에서는 역할에 맞는 버튼 노출)
  const showApplyButton = mode === "browse" && displayStatus === "open";
  const showRequesterCancel =
    (mode === "requested" || (mode === "browse" && isOwner)) && displayStatus === "open";
  const showMatchedCancelPolicy = mode === "requested" && displayStatus === "matched";

  function handleApplyClick() {
    // 1) 클라이언트 즉시 검증: 의뢰자 ID(requester_id) === 로그인 회원 ID(currentUserId) 비교
    if (isOwner) {
      setAlertModal({
        title: "작업희망 불가 안내",
        body: "의뢰자는 작업을 희망할 수 없습니다.",
      });
      return;
    }

    if (applied) return;

    // 2) 서버 액션 검증 및 job_applications 생성 + 의뢰자 알림 발송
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
      <article className="flex items-center justify-between gap-2 rounded-xl border border-[#e3eaf0] bg-white px-3.5 py-2.5 shadow-[0_1px_4px_rgba(9,32,68,0.03)] transition hover:border-[#cbd5e1]">
        {/* 좌측 정보 영역: 클릭 시 의뢰 상세 화면 이동 */}
        <Link
          href={`/jobs/${job.id}`}
          prefetch
          className="min-w-0 flex-1 space-y-1 py-0.5 active:opacity-80"
        >
          {/* 1) 의뢰자(사업자명, 굵은 폰트) -> 2) 의뢰지역(시/도 시/군/구까지만) */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-tight">
            <span className="max-w-[10.5rem] truncate text-[13.5px] font-bold text-[#092044]">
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
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex shrink-0 items-center rounded-md border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[11px] font-bold leading-none text-[#092044]">
              {job.work_type}
            </span>
            <StatusPill status={displayStatus} compact />
            {isOwner && displayStatus === "open" && (job.applicant_count ?? 0) > 0 ? (
              <span className="inline-flex shrink-0 items-center rounded-full border border-[#092044]/20 bg-[#f1f5f9] px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-[#092044]">
                희망 {job.applicant_count}명
              </span>
            ) : null}
            {mode === "worked" && job.my_role_label ? (
              <span className="inline-flex shrink-0 items-center rounded-full border border-[#dfe6ee] bg-[#f8fafc] px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-[#475569]">
                {job.my_role_label}
              </span>
            ) : null}
          </div>
        </Link>

        {/* 우측 액션 버튼 + 5) 의뢰금액(우측 끝자락) */}
        <div className="flex shrink-0 items-center gap-2 pl-1">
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

          <Link
            href={`/jobs/${job.id}`}
            prefetch
            className="text-right active:opacity-80"
          >
            <p className="whitespace-nowrap text-sm font-extrabold tracking-tight tabular-nums text-[#092044]">
              {formatWon(job.fee)}원
            </p>
          </Link>
        </div>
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
