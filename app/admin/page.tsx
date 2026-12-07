import Link from "next/link";
import { AdminPanel } from "@/app/admin/admin-panel";
import { PushNotificationCard } from "@/app/me/push-notification-card";
import { SetupGuide } from "@/components/setup-guide";
import { Notice, PageHeader } from "@/components/ui";
import { listAllAdPermissionsForAdmin, listManageableAdSlides } from "@/lib/ads";
import { getBanners, listMembers } from "@/lib/data";
import { getSessionContext } from "@/lib/session";
import { listCrewByMemberIds, listCrewByOwnerIds } from "@/lib/crew-data";

export const metadata = { title: "관리자" };

export default async function AdminPage() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) return <SetupGuide />;
  if (session.schemaMissing) return <SetupGuide schemaMissing />;
  if (!session.profile?.is_admin || !session.user) {
    return (
      <div className="min-h-full bg-[#f8fafc] pb-8">
        <PageHeader title="관리자" />
        <div className="px-4 pt-4">
          <Notice tone="danger">관리자만 접근할 수 있습니다. ADMIN_EMAILS 또는 프로필의 관리자 지정이 필요합니다.</Notice>
        </div>
      </div>
    );
  }

  const [{ members, error }, banners, adPerms, adSlides, crewRows] = await Promise.all([
    listMembers(),
    getBanners(),
    listAllAdPermissionsForAdmin(),
    listManageableAdSlides({ userId: session.user.id, isAdmin: true }),
    listMembers().then(async (listed) =>
      listCrewByOwnerIds(
        listed.members.filter((member) => member.business_number).map((member) => member.id),
      ),
    ),
  ]);
  const crewByOwner: Record<string, typeof crewRows> = {};
  for (const row of crewRows) {
    crewByOwner[row.ownerProfileId] = [...(crewByOwner[row.ownerProfileId] ?? []), row];
  }

  // 연대 가입자(승인 대기·승인)의 소속 사업자 정보: 승인 대기 카드에서 최초가입자 승인 안내에 사용합니다.
  const memberCrewRows = error
    ? []
    : await listCrewByMemberIds(members.filter((member) => member.member_type === "company").map((member) => member.id));
  const crewAsMember: Record<string, (typeof memberCrewRows)[number]> = {};
  for (const row of memberCrewRows) {
    crewAsMember[row.memberProfileId] = row;
  }

  return (
    <div className="min-h-full bg-[#f8fafc] pb-8">
      <PageHeader
        title="승인 · 광고 관리"
        description="가입 회원을 검색·승인하고, 일반탈퇴·영구탈퇴와 광고 권한, 홈 배너를 관리합니다."
      />
      <div className="px-4 pt-3">
        <Link href="/admin/settings" prefetch className="text-xs font-bold text-[#5c6d7e] underline underline-offset-2">
          ← 관리자 설정으로 돌아가기
        </Link>
      </div>
      <div className="px-4 pt-4">
        <PushNotificationCard description="신규 가입·불량회원 신고가 접수되면 알림음과 함께 이 기기로 알려 드립니다. 관리자 기기(휴대폰·PC)마다 한 번씩 켜 주세요. 알림을 누르면 가입 승인 목록으로 이동합니다." />
      </div>
      {error ? (
        <div className="px-4 pt-4">
          <Notice tone="danger">회원 목록을 불러오지 못했습니다.</Notice>
        </div>
      ) : (
        <AdminPanel
          members={members}
          banners={banners}
          adPermissions={adPerms.permissions}
          activeSlideCount={adSlides.activeHomeCount}
          adsSchemaMissing={adPerms.schemaMissing || adSlides.schemaMissing}
          nowMs={adSlides.fetchedAtMs}
          crewByOwner={crewByOwner}
          crewAsMember={crewAsMember}
        />
      )}
    </div>
  );
}
