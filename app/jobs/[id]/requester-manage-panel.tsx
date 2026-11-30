"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { deleteRequesterJob } from "@/app/actions/jobs";
import { FeeAdjustPanel } from "@/app/jobs/[id]/fee-adjust-panel";
import { ApplicantSelectionList } from "@/components/applicant-selection-list";
import { ConfirmModal, Modal } from "@/components/ui";
import type { JobApplicant } from "@/lib/types";

export function RequesterManagePanel({
  jobId,
  status,
  completedAt,
  applicants,
  fee,
  sido,
  sigungu,
  notifiedCount,
}: {
  jobId: string;
  status: "open" | "matched" | "completed" | "cancelled";
  completedAt: string | null;
  applicants: JobApplicant[];
  fee: number;
  sido: string;
  sigungu: string;
  notifiedCount: number;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [alertModal, setAlertModal] = useState<{ title: string; body: string } | null>(null);
  const [pendingDelete, startDeleteTransition] = useTransition();

  // 매칭 확정 전(요청중)일 때만 1회성으로 작업희망자 선택 리스트 노출
  const isOpen = status === "open" && !completedAt;
  const isMatched = status === "matched" && !completedAt;
  const pendingApplicants = applicants.filter((a) => a.status === "pending");

  function handleConfirmDelete() {
    startDeleteTransition(async () => {
      const result = await deleteRequesterJob(jobId);
      if (!result.ok) {
        setConfirmOpen(false);
        setAlertModal({ title: "취소 불가 안내", body: result.message });
        return;
      }
      setConfirmOpen(false);
      router.replace("/jobs?tab=requested");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {/* 1) 요청중 상태: 별점 높은 순 작업희망자 리스트 및 직접 선택 매칭 (1회성 노출) */}
      {isOpen ? (
        <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                작업희망자 리스트 (별점 높은 순)
              </h3>
              <p className="mt-1 pl-2.5 text-[11px] text-[#5c6d7e]">
                평균 별점·누적 점수가 높은 작업자부터 정렬됩니다. 원하는 작업자를 직접 선택해 매칭을 확정하세요.
              </p>
            </div>
            <span className="rounded-full border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-0.5 text-xs font-bold text-[#092044]">
              {pendingApplicants.length}명 지원
            </span>
          </div>

          {pendingApplicants.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-[#dfe6ee] bg-[#f8fafc] px-3.5 py-3 text-xs leading-5 text-[#5c6d7e]">
              아직 작업희망을 신청한 회원이 없습니다. 회원이 작업희망을 클릭하면 가입 이미지·연락처·별점·수행 건수와 함께 이곳에 별점순으로 표시됩니다.
            </p>
          ) : (
            <div className="mt-3.5">
              <ApplicantSelectionList jobId={jobId} applicants={pendingApplicants} />
            </div>
          )}
        </section>
      ) : null}

      {isOpen ? (
        <FeeAdjustPanel
          jobId={jobId}
          fee={fee}
          sido={sido}
          sigungu={sigungu}
          previousSendCount={notifiedCount}
        />
      ) : null}

      {/* 2) 의뢰자 전용 취소(완전 삭제) 영역 */}
      {isOpen ? (
        <section className="rounded-2xl border border-[#f1c4c0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.03)]">
          <h3 className="border-l-2 border-[#b42318] pl-2 text-xs font-extrabold text-[#b42318]">
            의뢰 취소 (완전 삭제)
          </h3>
          <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
            매칭 전(요청중) 의뢰를 취소하면 홈, 지역 목록, 내 의뢰 목록 등 앱 내 모든 의뢰박스에서 완전히 삭제됩니다.
          </p>
          <button
            type="button"
            disabled={pendingDelete}
            onClick={() => setConfirmOpen(true)}
            className="mt-3.5 flex h-11 w-full items-center justify-center rounded-xl border border-[#f1c4c0] bg-[#fef5f4] text-sm font-extrabold text-[#b42318] transition active:bg-[#fde8e6] disabled:opacity-50"
          >
            의뢰 취소 및 앱에서 완전 삭제
          </button>
        </section>
      ) : null}

      {isMatched ? (
        <section className="rounded-2xl border border-[#dfe6ee] bg-white p-4 text-xs leading-5 text-[#5c6d7e]">
          작업자와 매칭이 성사되어 <strong className="font-bold text-[#092044]">진행중</strong>인 의뢰는 일방 취소·삭제할 수 없습니다. 일정 변경이나 취소가 필요한 경우 위 연락처로 작업자와 먼저 협의해 주세요.
        </section>
      ) : null}

      {confirmOpen ? (
        <ConfirmModal
          title="의뢰 취소 확인"
          body={"의뢰를 취소하면 앱에서 완전히 삭제됩니다. 취소하시겠습니까?\n(이미 발송 완료된 알림톡 포인트 정산 기록은 유지됩니다.)"}
          confirmLabel="의뢰 취소 · 삭제"
          cancelLabel="유지하기"
          danger
          pending={pendingDelete}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      ) : null}

      {alertModal ? (
        <Modal
          title={alertModal.title}
          body={alertModal.body}
          onClose={() => setAlertModal(null)}
        />
      ) : null}
    </div>
  );
}
