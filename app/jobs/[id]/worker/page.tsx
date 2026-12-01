import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SetupGuide } from "@/components/setup-guide";
import { WorkerRatingBadge } from "@/components/star-rating";
import { Notice, PageHeader, StatusPill } from "@/components/ui";
import { getMatchedWorkerProfile } from "@/lib/data";
import {
  displayLabel,
  formatBusinessNumber,
  formatLandlineOrPhone,
  formatPhone,
  formatVisit,
  shortSido,
} from "@/lib/format";
import { formatScore10, formatStars5 } from "@/lib/rating-utils";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "매칭 작업자 증명사진 · 프로필" };

export default async function MatchedWorkerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.user) redirect(`/login?next=/jobs/${id}/worker`);

  if (!session.profile) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="매칭 작업자 프로필" description="매칭된 작업자의 증명사진과 프로필 정보입니다." />
        <div className="px-4 pt-4">
          <Notice tone="warn">회원 프로필을 찾지 못했습니다. 다시 로그인해 주세요.</Notice>
        </div>
      </div>
    );
  }

  const result = await getMatchedWorkerProfile(id, {
    userId: session.user.id,
    isAdmin: session.profile.is_admin,
    status: session.profile.status,
  });

  if (!result.ok && result.code === "not_found") notFound();

  return (
    <div className="min-h-full bg-[#f8fafc] pb-10">
      <PageHeader
        title="매칭 작업자 프로필"
        description="매칭이 성사된 의뢰자·작업자·관리자만 열람할 수 있는 본인 확인 페이지입니다."
      />

      {!result.ok ? (
        <div className="space-y-4 px-4 pt-4">
          <Notice tone={result.code === "not_matched" ? "warn" : "danger"}>{result.message}</Notice>
          <Link
            href={`/jobs/${id}`}
            prefetch
            className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white"
          >
            의뢰 상세로 이동
          </Link>
        </div>
      ) : (
        <div className="space-y-4 px-4 pt-4">
          {/* 1. 증명사진 / 업체 로고 선명 확인 카드 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                {result.data.idPhotoKind === "company_logo" ? "업체 로고 (증명사진 대체)" : "작업자 증명사진"}
              </h2>
              <StatusPill status={result.data.status} />
            </div>

            <div className="mt-4 flex flex-col items-center">
              <div
                className={
                  result.data.idPhotoKind === "company_logo"
                    ? "w-full max-w-[260px] overflow-hidden rounded-2xl border border-[#dfe6ee] bg-white shadow-sm"
                    : "w-full max-w-[240px] overflow-hidden rounded-2xl border border-[#dfe6ee] bg-[#f8fafc] shadow-sm"
                }
              >
                <div className={result.data.idPhotoKind === "company_logo" ? "aspect-[4/3] w-full p-3" : "aspect-[3/4] w-full"}>
                  {result.data.hasIdPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/id-photo/${result.data.workerId}?jobId=${result.data.jobId}`}
                      alt={
                        result.data.idPhotoKind === "company_logo"
                          ? `${result.data.companyName} 업체 로고`
                          : `${result.data.contactName} 작업자 증명사진`
                      }
                      className={
                        result.data.idPhotoKind === "company_logo"
                          ? "h-full w-full object-contain"
                          : "h-full w-full object-cover"
                      }
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-[#64748b]">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.5}
                        className="h-12 w-12 text-[#94a3b8]"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="8.5" r="3.5" />
                        <path strokeLinecap="round" d="M5.5 19.5a6.5 6.5 0 0 1 13 0" />
                      </svg>
                      <p className="text-xs font-bold text-[#092044]">등록된 증명사진·로고가 없습니다.</p>
                      <p className="text-[11px] leading-4 text-[#5c6d7e]">
                        기존 가입 회원이거나 이미지 미등록 상태입니다.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 text-center">
                <span className="inline-flex rounded-full border border-[#c89516]/40 bg-[#fdf8ed] px-3 py-0.5 text-[11px] font-bold text-[#092044]">
                  {result.data.memberType === "freelancer" ? "개인 프리랜서" : "업체 관계자"}
                </span>
                <h3 className="mt-2 text-xl font-extrabold text-[#092044]">
                  {displayLabel(
                    result.data.memberType,
                    result.data.companyName,
                    result.data.contactName,
                  )}
                </h3>
                <p className="mt-0.5 text-sm font-medium text-[#5c6d7e]">
                  담당자 {result.data.contactName} · {formatPhone(result.data.phone)}
                </p>
                <div className="mt-2.5 flex justify-center">
                  <WorkerRatingBadge stats={result.data.ratingStats} size="md" />
                </div>
              </div>
            </div>

            {result.data.phone !== "탈퇴회원 (비공개)" ? (
              <a
                href={`tel:${result.data.phone}`}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
              >
                작업자에게 전화 걸기 · {formatPhone(result.data.phone)}
              </a>
            ) : null}
          </section>

          {/* 1-2. 누적 별점 및 수행 실적 요약 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                별점 평가 · 누적 수행 실적
              </h2>
              <span className="inline-flex items-center rounded-md border border-[#e3e8ef] bg-[#f4f6f9] px-2 py-0.5 text-[11px] font-medium text-[#64748b]">
                수행 {result.data.ratingStats.completedCount.toLocaleString("ko-KR")}건
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-[#e8eef3] bg-[#f8fafc] px-2 py-2.5">
                <p className="text-[11px] font-semibold text-[#64748b]">평균 별점</p>
                <p className="mt-1 text-base font-extrabold text-[#092044]">
                  {result.data.ratingStats.ratingCount > 0
                    ? `★ ${formatStars5(result.data.ratingStats.averageStars5)}`
                    : "미평가"}
                </p>
                <p className="text-[10.5px] font-medium text-[#946c0a]">
                  {result.data.ratingStats.ratingCount > 0
                    ? `${formatScore10(result.data.ratingStats.averageScore10)}점 / 10점`
                    : "평가 0건"}
                </p>
              </div>
              <div className="rounded-xl border border-[#e8eef3] bg-[#f8fafc] px-2 py-2.5">
                <p className="text-[11px] font-semibold text-[#64748b]">누적 점수</p>
                <p className="mt-1 text-base font-extrabold text-[#092044]">
                  {result.data.ratingStats.totalScore.toLocaleString("ko-KR")}점
                </p>
                <p className="text-[10.5px] font-medium text-[#64748b]">
                  평가 {result.data.ratingStats.ratingCount.toLocaleString("ko-KR")}건 합산
                </p>
              </div>
              <div className="rounded-xl border border-[#e8eef3] bg-[#f8fafc] px-2 py-2.5">
                <p className="text-[11px] font-semibold text-[#64748b]">누적 수행</p>
                <p className="mt-1 text-sm font-bold text-[#475569]">
                  {result.data.ratingStats.completedCount.toLocaleString("ko-KR")}건
                </p>
                <p className="text-[10.5px] font-medium text-[#64748b]">작업 완료 기준</p>
              </div>
            </div>
          </section>

          {/* 2. 작업자 핵심 프로필 상세 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              업체 · 담당자 프로필 정보
            </h2>

            <dl className="mt-3.5 space-y-2.5 border-t border-[#e8eef3] pt-3.5 text-sm">
              <InfoRow
                label="업체명"
                value={result.data.memberType === "freelancer" ? "프리랜서" : result.data.companyName}
              />
              <InfoRow
                label="사업자번호"
                value={
                  result.data.businessNumber
                    ? formatBusinessNumber(result.data.businessNumber)
                    : result.data.memberType === "freelancer"
                      ? "해당 없음 (개인 프리랜서)"
                      : "미등록"
                }
              />
              <InfoRow label="담당자명" value={result.data.contactName} />
              <InfoRow label="휴대폰" value={formatPhone(result.data.phone)} />
              {result.data.companyPhone ? (
                <InfoRow label="업체 전화번호" value={formatLandlineOrPhone(result.data.companyPhone)} />
              ) : null}
              <InfoRow
                label="업체 주소지"
                value={
                  [result.data.companyAddress, result.data.companyAddressDetail]
                    .filter((part) => typeof part === "string" && part.trim().length > 0)
                    .join(" ") || result.data.baseLocation
                }
              />
            </dl>

            <div className="mt-4 border-t border-[#e8eef3] pt-4">
              <p className="text-xs font-bold text-[#5c6d7e]">활동 가능 지역</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {result.data.regions.length > 0 ? (
                  result.data.regions.map((region) => (
                    <span
                      key={`${region.sido}-${region.sigungu}`}
                      className="rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-1 text-xs font-semibold text-[#092044]"
                    >
                      {shortSido(region.sido)} {region.sigungu}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#5c6d7e]">{result.data.baseLocation}</span>
                )}
              </div>
            </div>
          </section>

          {/* 3. 연결된 현장 의뢰 요약 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                연결된 현장 의뢰
              </h2>
              <StatusPill status={result.data.jobCompletedAt ? "completed" : result.data.jobStatus} />
            </div>

            <dl className="mt-3 space-y-2 text-sm">
              <InfoRow
                label="현장 지역"
                value={`${shortSido(result.data.jobSido)} ${result.data.jobSigungu}`}
              />
              <InfoRow label="작업 유형" value={result.data.jobWorkType} />
              <InfoRow label="희망 방문" value={formatVisit(result.data.jobVisitAt)} />
            </dl>

            <Link
              href={`/jobs/${result.data.jobId}`}
              prefetch
              className="mt-4 flex h-11 w-full items-center justify-center rounded-xl border border-[#dfe6ee] bg-[#f8fafc] text-sm font-bold text-[#092044] active:bg-[#eef2f6]"
            >
              현장 의뢰 상세 보기
            </Link>
          </section>
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-[#5c6d7e]">{label}</dt>
      <dd className="text-right font-semibold text-[#122033]">{value}</dd>
    </div>
  );
}
