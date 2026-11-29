import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader, StatusPill } from "@/components/ui";
import { getMyAdPermission } from "@/lib/ads";
import { displayLabel, formatDateDot, formatPhone, shortSido } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "내 정보" };

export default async function MePage() {
  const session = await getSessionContext({ includeRegions: true });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;

  if (!session.user) {
    return (
      <div className="pb-6">
        <PageHeader title="내 정보" description="로그인하면 승인 상태와 활동 지역을 볼 수 있습니다." />
        <div className="mt-4 grid grid-cols-2 gap-2 px-5">
          <Link href="/login" prefetch className="flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white">
            로그인
          </Link>
          <Link href="/signup" prefetch className="flex h-12 items-center justify-center rounded-2xl border border-line text-sm font-bold text-navy">
            회원가입
          </Link>
        </div>
      </div>
    );
  }

  const profile = session.profile;
  const adPerm = profile && !profile.is_admin ? await getMyAdPermission(session.user.id) : null;

  return (
    <div className="pb-6">
      <PageHeader title="내 정보" />
      {!profile ? (
        <div className="mt-4 px-5">
          <Notice tone="warn">프로필이 없습니다. Supabase에 schema.sql이 실행됐는지 확인해 주세요.</Notice>
        </div>
      ) : (
        <div className="mt-4 space-y-4 px-5">
          <section className="rounded-3xl border border-line bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-mute">{profile.member_type === "freelancer" ? "개인 프리랜서" : "업체 관계자"}</p>
                <h2 className="mt-1 text-xl font-extrabold">
                  {displayLabel(profile.member_type, profile.company_name, profile.contact_name)}
                </h2>
              </div>
              <StatusPill status={profile.status} />
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <Info label="담당자" value={profile.contact_name} />
              <Info label="연락처" value={formatPhone(profile.phone)} />
              <Info label="소재지" value={profile.base_location} />
              <Info label="이메일" value={session.user.email ?? "-"} />
            </dl>
          </section>
          {profile.status === "pending" ? (
            <Notice tone="warn">승인 대기입니다. 관리자가 승인하기 전에는 의뢰를 올리거나 받을 수 없습니다.</Notice>
          ) : null}
          {profile.status === "rejected" ? <Notice tone="danger">가입이 거절되었습니다.</Notice> : null}
          <section className="rounded-3xl border border-line bg-white p-5">
            <h3 className="text-sm font-extrabold">활동 가능 지역</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {session.regions.map((region) => (
                <span key={`${region.sido}-${region.sigungu}`} className="rounded-full bg-paper px-3 py-1.5 text-xs font-semibold">
                  {shortSido(region.sido)} {region.sigungu}
                </span>
              ))}
            </div>
          </section>

          {adPerm?.active && adPerm.permission ? (
            <section className="rounded-3xl border border-line bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink">광고 배너 등록 권한</h3>
                <span className="rounded-full bg-ok/10 px-2.5 py-0.5 text-xs font-bold text-ok">
                  활성 ({adPerm.permission.duration_months}개월)
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-mute">
                만료일 {formatDateDot(adPerm.permission.expires_at)}까지 홈 상단 슬라이드 배너 및 세부 랜딩페이지를 등록·편집할 수 있습니다.
              </p>
              <Link
                href="/ads/manage"
                prefetch
                className="mt-3.5 flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white"
              >
                내 슬라이드 광고 관리
              </Link>
            </section>
          ) : null}

          {profile.is_admin ? (
            <div className="grid grid-cols-2 gap-2">
              <Link href="/admin" prefetch className="flex h-12 items-center justify-center rounded-2xl bg-navy text-sm font-bold text-white">
                관리자 승인·권한
              </Link>
              <Link href="/ads/manage" prefetch className="flex h-12 items-center justify-center rounded-2xl border border-navy bg-white text-sm font-bold text-navy">
                슬라이드 광고 관리
              </Link>
            </div>
          ) : null}
        </div>
      )}
      <form action={signOut} className="mt-6 px-5">
        <button type="submit" className="flex h-12 w-full items-center justify-center rounded-2xl border border-line bg-white text-sm font-bold text-ink">
          로그아웃
        </button>
      </form>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-mute">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}
