"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteRequesterJob, selectJobApplicant } from "@/app/actions/jobs";
import { ConfirmModal, Modal } from "@/components/ui";
import { displayLabel, shortSido } from "@/lib/format";
import type { JobApplicant } from "@/lib/types";

export function RequesterManagePanel({
  jobId,
  status,
  completedAt,
  applicants,
}: {
  jobId: string;
  status: "open" | "matched" | "completed" | "cancelled";
  completedAt: string | null;
  applicants: JobApplicant[];
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [alertModal, setAlertModal] = useState<{ title: string; body: string } | null>(null);
  const [pendingDelete, startDeleteTransition] = useTransition();
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [, startSelectTransition] = useTransition();

  const isOpen = status === "open" && !completedAt;
  const isMatched = status === "matched" && !completedAt;

  function handleSelectApplicant(applicantId: string) {
    setSelectingId(applicantId);
    startSelectTransition(async () => {
      const result = await selectJobApplicant(jobId, applicantId);
      setSelectingId(null);
      if (!result.ok) {
        setAlertModal({ title: "매칭 처리 안내", body: result.message });
        return;
      }
      router.refresh();
    });
  }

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
      {/* 1) 요청중 상태: 작업희망자 목록 및 선택 */}
      {isOpen ? (
        <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              작업희망 신청자
            </h3>
            <span className="rounded-full border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-0.5 text-xs font-bold text-[#092044]">
              {applicants.length}명
            </span>
          </div>

          {applicants.length === 0 ? (
            <p className="mt-2.5 text-xs leading-5 text-[#5c6d7e]">
              아직 작업희망을 신청한 회원이 없습니다. 회원이 작업희망을 신청하면 이곳에서 확인하고 최종 매칭을 확정할 수 있습니다.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {applicants.map((applicant) => {
                const label = displayLabel(
                  applicant.memberType,
                  applicant.companyName,
                  applicant.contactName,
                );
                const regionPreview = applicant.regions
                  .slice(0, 3)
                  .map((r) => `${shortSido(r.sido)} ${r.sigungu}`)
                  .join(", ");
                const busy = selectingId === applicant.applicantId;

                return (
                  <div
                    key={applicant.applicationId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#dfe6ee] bg-[#f8fafc] px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate text-sm font-bold text-[#092044]">{label}</p>
                      <p className="truncate text-xs text-[#5c6d7e]">
                        {applicant.baseLocation}
                        {regionPreview ? ` · 활동: ${regionPreview}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(selectingId)}
                      onClick={() => handleSelectApplicant(applicant.applicantId)}
                      className="shrink-0 rounded-xl bg-[#092044] px-3.5 py-2 text-xs font-extrabold text-white active:bg-[#123163] disabled:opacity-50"
                    >
                      {busy ? "확정 중..." : "매칭 확정"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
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
