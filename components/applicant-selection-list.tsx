"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { selectJobApplicant } from "@/app/actions/jobs";
import { WorkerRatingBadge } from "@/components/star-rating";
import { ConfirmModal, Modal } from "@/components/ui";
import { displayLabel, formatLandlineOrPhone, formatPhone, shortSido } from "@/lib/format";
import type { JobApplicant } from "@/lib/types";

export function ApplicantSelectionList({
  jobId,
  applicants,
  compact = false,
}: {
  jobId: string;
  applicants: JobApplicant[];
  compact?: boolean;
}) {
  const router = useRouter();
  const [confirmTarget, setConfirmTarget] = useState<JobApplicant | null>(null);
  const [alertModal, setAlertModal] = useState<{ title: string; body: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const pendingApplicants = applicants.filter((a) => a.status === "pending");

  function handleConfirmSelect() {
    if (!confirmTarget) return;
    const targetId = confirmTarget.applicantId;
    startTransition(async () => {
      const result = await selectJobApplicant(jobId, targetId);
      setConfirmTarget(null);
      if (!result.ok) {
        setAlertModal({ title: "매칭 처리 안내", body: result.message });
        return;
      }
      router.refresh();
    });
  }

  return (
    <>
      <div className="space-y-2.5">
        {pendingApplicants.map((applicant, idx) => {
          const titleLabel = displayLabel(
            applicant.memberType,
            applicant.companyName,
            applicant.contactName,
          );
          const companyBadge =
            applicant.memberType === "freelancer" ? "개인 프리랜서" : applicant.companyName;
          const regionPreview =
            applicant.regions.length > 0
              ? applicant.regions
                  .slice(0, 4)
                  .map((r) => `${shortSido(r.sido)} ${r.sigungu}`)
                  .join(", ") +
                (applicant.regions.length > 4 ? ` 외 ${applicant.regions.length - 4}곳` : "")
              : applicant.baseLocation;
          const photoUrl = applicant.hasIdPhoto
            ? `/api/id-photo/${applicant.applicantId}?jobId=${jobId}`
            : null;
          const isLogo = applicant.idPhotoKind === "company_logo";

          return (
            <div
              key={applicant.applicationId}
              className={`rounded-xl border border-[#dfe6ee] bg-[#f8fafc] ${
                compact ? "p-3" : "p-3.5"
              } transition hover:border-[#c89516]/60`}
            >
              <div className="flex items-start gap-3">
                {/* 좌측: 가입 시 업로드한 이미지(증명사진 또는 대체 업체 로고) */}
                <div
                  className={`relative shrink-0 overflow-hidden rounded-xl border border-[#dfe6ee] ${
                    isLogo ? "bg-white p-1" : "bg-[#eef2f6]"
                  } ${compact ? "h-16 w-14" : "h-20 w-16"}`}
                >
                  <span className="absolute top-1 left-1 z-10 rounded bg-[#092044]/85 px-1 py-0.5 text-[9.5px] font-extrabold leading-none text-[#f5d47a]">
                    {idx + 1}순위
                  </span>
                  {photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoUrl}
                      alt={
                        isLogo
                          ? `${companyBadge} 업체 로고`
                          : `${applicant.contactName} 증명사진`
                      }
                      className={`h-full w-full ${isLogo ? "object-contain" : "object-cover"}`}
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center text-[#94a3b8]">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.6}
                        className="h-6 w-6"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="8.5" r="3.5" />
                        <path strokeLinecap="round" d="M5.5 19.5a6.5 6.5 0 0 1 13 0" />
                      </svg>
                      <span className="mt-0.5 text-[9px] font-semibold">미등록</span>
                    </div>
                  )}
                </div>

                {/* 중앙: 업체명 · 담당자명 · 별점/누적/수행건수 · 연락처 · 활동지역 */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold text-[#092044]">
                      {titleLabel}
                    </span>
                    <span className="rounded border border-[#c89516]/35 bg-[#fdf8ed] px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#092044]">
                      {applicant.memberType === "freelancer" ? "프리랜서" : "업체"}
                    </span>
                  </div>

                  {/* 평균 별점(누적 점수/건수) + 소형 차분한 수행 건수 병기 */}
                  <WorkerRatingBadge stats={applicant.ratingStats} size="xs" />

                  <p className="text-xs font-medium text-[#334155]">
                    담당 {applicant.contactName} ·{" "}
                    <span className="font-semibold text-[#092044]">
                      {formatPhone(applicant.phone)}
                    </span>
                    {applicant.companyPhone ? (
                      <span className="text-[#64748b]">
                        {" "}
                        (대표 {formatLandlineOrPhone(applicant.companyPhone)})
                      </span>
                    ) : null}
                  </p>

                  <p className="text-[11.5px] leading-4 text-[#5c6d7e]">
                    활동 지역: {regionPreview}
                  </p>
                </div>
              </div>

              {/* 하단: 직접 선택해 매칭 확정 버튼 (1회성 확정) */}
              <div className="mt-2.5 flex items-center justify-end gap-2 border-t border-[#e5ebf2] pt-2.5">
                <a
                  href={`tel:${applicant.phone}`}
                  className="inline-flex h-8 items-center justify-center rounded-lg border border-[#dfe6ee] bg-white px-2.5 text-[11.5px] font-bold text-[#092044] hover:border-[#092044]"
                >
                  전화 문의
                </a>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirmTarget(applicant)}
                  className="inline-flex h-8 items-center justify-center rounded-lg bg-[#092044] px-3.5 text-xs font-extrabold text-white shadow-xs transition active:bg-[#123163] disabled:opacity-50"
                >
                  이 작업자로 매칭 확정
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {confirmTarget ? (
        <ConfirmModal
          title="작업자 최종 매칭 확정"
          body={`${displayLabel(
            confirmTarget.memberType,
            confirmTarget.companyName,
            confirmTarget.contactName,
          )} (${confirmTarget.contactName}) 회원과 매칭을 확정하시겠습니까?\n\n확정 시 의뢰 상태가 '진행중'으로 전환되며, 지원자 선택 리스트는 종료되고 작업자에게 매칭 푸시 알림이 전송되고 작업자 상세 정보가 제공됩니다.`}
          confirmLabel="매칭 확정하기"
          cancelLabel="취소"
          pending={pending}
          onConfirm={handleConfirmSelect}
          onCancel={() => setConfirmTarget(null)}
        />
      ) : null}

      {alertModal ? (
        <Modal
          title={alertModal.title}
          body={alertModal.body}
          onClose={() => setAlertModal(null)}
        />
      ) : null}
    </>
  );
}
