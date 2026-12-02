import Link from "next/link";
import { redirect } from "next/navigation";
import { AdManager } from "@/app/ads/manage/ad-manager";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { getMyAdPermission, listManageableAdSlides } from "@/lib/ads";
import { isAdPlacement } from "@/lib/ads-constants";
import { formatDateDot } from "@/lib/format";
import { getSessionContext } from "@/lib/session";

export const metadata = { title: "슬라이드 광고 관리" };

export default async function AdManagePage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; placement?: string }>;
}) {
  const [session, query] = await Promise.all([
    getSessionContext({ includeRegions: false }),
    searchParams,
  ]);

  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.user || !session.profile) {
    redirect("/login?next=/ads/manage");
  }

  const isAdmin = session.profile.is_admin;
  const myPerm = isAdmin ? null : await getMyAdPermission(session.user.id);

  if (!isAdmin && !myPerm?.active) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader
          title="슬라이드 광고 관리"
          description="광고 배너 및 랜딩페이지 등록은 관리자 또는 권한이 부여된 회원만 가능합니다."
        />
        <div className="space-y-3 px-4 pt-4">
          <Notice tone="danger">
            현재 계정에 활성화된 광고 배너 등록·편집 권한이 없습니다.
            {myPerm?.permission
              ? ` (부여 기간 만료일: ${formatDateDot(myPerm.permission.expires_at)})`
              : ""}
          </Notice>
          <Link
            href="/"
            prefetch
            className="flex h-12 items-center justify-center rounded-xl bg-[#092044] text-sm font-bold text-white"
          >
            홈으로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  const listResult = await listManageableAdSlides({
    userId: session.user.id,
    isAdmin,
  });

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="슬라이드 광고 관리"
        description={
          isAdmin
            ? "홈 상단, 마켓, 내 의뢰 1~4번 슬라이드를 위치별로 따로 등록·수정합니다."
            : `부여된 광고 권한 기간(${myPerm?.permission?.duration_months ?? 1}개월 · 만료일 ${formatDateDot(myPerm?.permission?.expires_at ?? "")}) 동안 위치별 배너를 관리할 수 있습니다.`
        }
      />

      {isAdmin ? (
        <div className="px-4 pt-3">
          <Link
            href="/admin"
            prefetch
            className="inline-flex items-center rounded-lg border border-[#dfe6ee] bg-white px-3 py-1.5 text-xs font-bold text-[#092044] active:bg-[#f8fafc]"
          >
            ‹ 관리자 회원 승인·권한 화면
          </Link>
        </div>
      ) : null}

      {listResult.schemaMissing ? (
        <div className="px-4 pt-4">
          <Notice tone="warn">
            Supabase DB에 광고 전용 테이블(`ad_slides`, `ad_permissions`)이 아직 생성되지 않았습니다.
            Supabase SQL Editor에서 `supabase/migrate-ads.sql` 파일을 1회 실행하면 즉시 활성화됩니다.
          </Notice>
        </div>
      ) : null}

      {listResult.error ? (
        <div className="px-4 pt-4">
          <Notice tone="danger">광고 목록을 불러오지 못했습니다: {listResult.error}</Notice>
        </div>
      ) : null}

      <AdManager
        slides={listResult.slides}
        activeHomeCount={listResult.activeHomeCount}
        isAdmin={isAdmin}
        permissionExpiresAt={myPerm?.permission?.expires_at ?? null}
        initialEditId={query.edit ?? null}
        initialPlacement={isAdPlacement(query.placement) ? query.placement : null}
        nowMs={listResult.fetchedAtMs}
      />
    </div>
  );
}
