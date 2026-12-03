import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { CrewManager } from "@/app/me/crew-manager";
import { ActivityScheduleCard } from "@/app/me/activity-schedule-card";
import { IdPhotoCard } from "@/app/me/id-photo-card";
import { MyActivitySection } from "@/app/me/my-activity-section";
import { PointTransferCard } from "@/app/me/point-transfer-card";
import { ProfileEditCard } from "@/app/me/profile-edit-card";
import { PurposeSelector } from "@/app/me/purpose-selector";
import { PushNotificationCard } from "@/app/me/push-notification-card";
import { WithdrawAccountSection } from "@/app/me/withdraw-account-section";
import { SetupGuide } from "@/components/setup-guide";
import { WorkerRatingBadge } from "@/components/star-rating";
import { Notice, PageHeader, StatusPill } from "@/components/ui";
import { ADMIN_MENU_GROUPS } from "@/lib/admin-menu";
import { getMyAdPermission } from "@/lib/ads";
import {
  getProfileActivitySchedule,
  listMyPointTransfers,
  listMyRequestedJobs,
  listMyWorkedJobs,
} from "@/lib/data";
import {
  displayLabel,
  formatBusinessNumber,
  formatDateDot,
  formatLandlineOrPhone,
  formatPhone,
  formatWon,
  shortSido,
} from "@/lib/format";
import { ALIMTALK_POINT_COST, activityPurposeLabel } from "@/lib/points-constants";
import { getSingleWorkerRatingStats } from "@/lib/ratings";
import { getSessionContext } from "@/lib/session";
import { listCrewForMember, listCrewForOwner } from "@/lib/crew-data";

export const metadata = { title: "내 정보" };

export default async function MePage() {
  const session = await getSessionContext({ includeRegions: true });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  if (!session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="내 정보" description="로그인하면 가입 승인 상태와 활동 가능 지역을 확인할 수 있습니다." />
        <div className="px-4 pt-4">
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <p className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              계정 안내
            </p>
            <p className="mt-2 text-sm leading-6 text-[#5c6d7e]">
              회원 계정에 로그인하거나 신규 가입을 진행해 주세요.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link
                href="/login"
                prefetch
                className="flex h-11 items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white active:bg-[#123163]"
              >
                로그인
              </Link>
              <Link
                href="/signup"
                prefetch
                className="flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#092044] active:bg-[#f8fafc]"
              >
                회원가입
              </Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const profile = session.profile;
  const [adPerm, requestedResult, workedResult, myRatingStats, activitySchedule, pointTransfers, ownedCrew, myCrew] =
    await Promise.all([
    profile && !profile.is_admin ? getMyAdPermission(session.user.id) : Promise.resolve(null),
    listMyRequestedJobs(session.user.id, 100),
    listMyWorkedJobs(session.user.id, 100),
    getSingleWorkerRatingStats(session.user.id),
    getProfileActivitySchedule(session.user.id),
    listMyPointTransfers(session.user.id),
    profile?.business_number ? listCrewForOwner(session.user.id) : Promise.resolve([]),
    listCrewForMember(session.user.id),
  ]);

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader title="내 정보" description="등록된 회원 정보, 보유 포인트 및 활동 목적·지역 현황입니다." />
      {!profile ? (
        <div className="px-4 pt-4">
          <Notice tone="warn">프로필이 없습니다. Supabase에 schema.sql이 실행됐는지 확인해 주세요.</Notice>
        </div>
      ) : (
        <div className="space-y-4 px-4 pt-4">
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="border-l-2 border-[#c89516] pl-2 text-xs font-bold text-[#092044]">
                  {profile.member_type === "freelancer" ? "개인 프리랜서" : "업체 관계자"}
                </p>
                <h2 className="mt-1.5 text-xl font-extrabold text-[#092044]">
                  {displayLabel(profile.member_type, profile.company_name, profile.contact_name)}
                </h2>
              </div>
              <StatusPill status={profile.status} />
            </div>
            <dl className="mt-4 space-y-2.5 border-t border-[#e8eef3] pt-4 text-sm">
              {profile.member_type === "company" && profile.business_number ? (
                <Info label="사업자번호" value={formatBusinessNumber(profile.business_number)} />
              ) : null}
              <Info label="담당자" value={profile.contact_name} />
              {profile.job_title ? <Info label="직급" value={profile.job_title} /> : null}
              <Info label="휴대전화" value={formatPhone(profile.phone)} />
              {profile.company_phone ? (
                <Info label="업체 전화번호" value={formatLandlineOrPhone(profile.company_phone)} />
              ) : null}
              <Info
                label="업체 주소지"
                value={
                  profile.company_address
                    ? [
                        profile.postcode ? `(${profile.postcode})` : "",
                        profile.company_address,
                        profile.company_address_detail ?? "",
                      ]
                        .filter(Boolean)
                        .join(" ")
                    : profile.base_location
                }
              />
              <Info label="이메일" value={session.user.email ?? "-"} />
              <Info label="활동 목적" value={activityPurposeLabel(profile.activity_purpose)} />
            </dl>
          </section>

          <CrewManager owned={ownedCrew} mine={myCrew} />

          {/* 본인 업체·연락처·주소지·활동 지역 수정 */}
          <ProfileEditCard
            profile={{
              memberType: profile.member_type,
              companyName: profile.company_name,
              businessNumber: profile.business_number ?? null,
              contactName: profile.contact_name,
              phone: profile.phone,
              companyPhone: profile.company_phone ?? null,
              postcode: profile.postcode ?? null,
              companyAddress: profile.company_address ?? null,
              companyAddressDetail: profile.company_address_detail ?? null,
              baseLocation: profile.base_location,
            }}
            regions={session.regions.map((region) => ({ sido: region.sido, sigungu: region.sigungu }))}
          />

          {/* 보유 포인트 카드 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                  보유 포인트
                </h3>
                <p className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums text-[#092044]">
                  {formatWon(profile.points)}
                  <span className="ml-1 text-base font-bold text-[#c89516]">P</span>
                </p>
              </div>
              <span className="rounded-xl border border-[#c89516]/35 bg-[#fdf8ed] px-3 py-1.5 text-xs font-bold text-[#092044]">
                알림톡 1건당 {ALIMTALK_POINT_COST}P
              </span>
            </div>
            <p className="mt-2.5 text-xs leading-5 text-[#5c6d7e]">
              의뢰 등록 시 알림톡 발송을 선택하면 수신 1명(1건)당 {ALIMTALK_POINT_COST}P가 차감되며(매칭 취소 후 재발송 포함, 발송 실패 건은 환불), 알림톡 미발송(앱 의뢰서만 등록) 시 포인트는 차감되지 않습니다.
            </p>
          </section>

          {/* 보유 포인트 타 회원 이관 · 이관 내역 */}
          <PointTransferCard
            currentPoints={profile.points}
            canTransfer={profile.status === "approved"}
            transfers={pointTransfers.transfers}
            schemaMissing={pointTransfers.schemaMissing}
          />

          {/* 내 작업 별점 · 누적 수행 건수 현황 카드 */}
          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                내 작업 평점 · 수행 실적
              </h3>
              <span className="text-[11px] font-medium text-[#64748b]">10점 만점 (반 개=1점)</span>
            </div>
            <div className="mt-3">
              <WorkerRatingBadge stats={myRatingStats} size="md" />
            </div>
            <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
              평점이 높을수록 지역 알림톡 인원 제한 시 우선 선발되며, 의뢰자의 작업희망자 목록 상단에 노출됩니다.
            </p>
          </section>

          {/* 내 의뢰 · 작업 진행 현황 (내가 의뢰한 건 / 내가 작업 진행한 건) */}
          <MyActivitySection
            requestedJobs={requestedResult.jobs}
            workedJobs={workedResult.jobs}
            currentUserId={session.user.id}
          />

          {/* 가입확인서 · 증명사진 / 업체 로고 */}
          <IdPhotoCard
            profileId={profile.id}
            memberType={profile.member_type}
            hasIdPhoto={Boolean(profile.id_photo_path)}
            initialPhotoKind={profile.id_photo_kind}
            memberStatus={profile.status}
          />

          {/* 가입·활동 목적 변경 */}
          <PurposeSelector initialPurpose={profile.activity_purpose} />

          {/* 알림톡 수신 활동 요일·시간대 */}
          <ActivityScheduleCard
            initialSchedule={activitySchedule.schedule}
            schemaReady={activitySchedule.schemaReady}
          />

          {/* 작업희망 접수 등 웹 푸시 알림 수신 설정 */}
          <PushNotificationCard />

          {profile.status === "pending" ? (
            <Notice tone="warn">승인 대기 상태입니다. 관리자 승인 완료 후 의뢰 등록과 수락이 가능합니다.</Notice>
          ) : null}
          {profile.status === "rejected" ? <Notice tone="danger">가입 신청이 거절되었습니다.</Notice> : null}

          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
              활동 가능 지역
            </h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {session.regions.length > 0 ? (
                session.regions.map((region) => (
                  <span
                    key={`${region.sido}-${region.sigungu}`}
                    className="rounded-lg border border-[#dfe6ee] bg-[#f8fafc] px-2.5 py-1 text-xs font-semibold text-[#092044]"
                  >
                    {shortSido(region.sido)} {region.sigungu}
                  </span>
                ))
              ) : (
                <p className="text-xs text-[#5c6d7e]">등록된 활동 가능 지역이 없습니다.</p>
              )}
            </div>
            <p className="mt-2.5 text-[11px] leading-4 text-[#5c6d7e]">
              활동 가능 지역은 위 &lsquo;회원 정보 수정&rsquo;에서 변경할 수 있습니다.
            </p>
          </section>

          {adPerm?.active && adPerm.permission ? (
            <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">
                  광고 배너 등록 권한
                </h3>
                <span className="rounded-full border border-[#bfe3dc] bg-[#f2fbf9] px-2.5 py-0.5 text-xs font-bold text-[#0f6b63]">
                  활성 ({adPerm.permission.duration_months}개월)
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
                만료일 {formatDateDot(adPerm.permission.expires_at)}까지 홈 상단 슬라이드 배너 및 세부 랜딩페이지를 등록·편집할 수 있습니다.
              </p>
              <Link
                href="/ads/manage"
                prefetch
                className="mt-3.5 flex h-11 items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white active:bg-[#123163]"
              >
                내 슬라이드 광고 관리
              </Link>
            </section>
          ) : null}

          <section className="rounded-2xl border border-[#e3eaf0] bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
            <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">불량회원 신고</h3>
            <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
              사업자번호, 업체명, 신고 사유를 제출하면 관리자에게 전달됩니다.
            </p>
            <Link
              href="/reports/new"
              prefetch
              className="mt-3.5 flex h-11 items-center justify-center rounded-xl border border-[#dfe6ee] bg-[#f8fafc] text-sm font-bold text-[#092044] active:bg-white"
            >
              신고서 작성
            </Link>
          </section>

          {profile.is_admin ? (
            <section className="rounded-2xl border border-[#c89516]/40 bg-white p-5 shadow-[0_2px_10px_rgba(9,32,68,0.04)]">
              <h3 className="border-l-2 border-[#c89516] pl-2 text-xs font-extrabold text-[#092044]">관리자 전용</h3>
              <p className="mt-2 text-xs leading-5 text-[#5c6d7e]">
                {ADMIN_MENU_GROUPS.flatMap((group) => group.items.map((item) => item.title)).join(" · ")}
              </p>
              <Link
                href="/admin/settings"
                prefetch
                className="mt-3.5 flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-extrabold text-white active:bg-[#123163]"
              >
                관리자 설정
              </Link>
            </section>
          ) : null}
        </div>
      )}
      <form action={signOut} className="mt-5 px-4">
        <button
          type="submit"
          className="flex h-12 w-full items-center justify-center rounded-xl border border-[#dfe6ee] bg-white text-sm font-bold text-[#122033] active:bg-[#f8fafc]"
        >
          로그아웃
        </button>
      </form>
      {profile ? (
        <div className="mt-3 px-4">
          <WithdrawAccountSection currentPoints={profile.points} />
        </div>
      ) : null}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-[#5c6d7e]">{label}</dt>
      <dd className="text-right font-semibold text-[#122033]">{value}</dd>
    </div>
  );
}
