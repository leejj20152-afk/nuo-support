import "server-only";

import { isActivityPurpose, isAlimtalkTargetPurpose } from "@/lib/points-constants";
import { EMPTY_WORKER_RATING_STATS, rankWithRandomTieBreak } from "@/lib/rating-utils";
import { getWorkerRatingStatsMap } from "@/lib/ratings";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MatchingMember } from "@/lib/types";

/**
 * 현장 시/도 + 시/군/구를 활동 가능 지역으로 둔 approved 회원이면서
 * 가입/활동 목적이 'perform'(수행 목적) 또는 'both'(모두 목적)이고
 * 탈퇴 처리되지 않은 회원만 조회합니다.
 *
 * 반환 목록은 평점(평균 별점 -> 누적 점수) 높은 구간이 먼저 배치되고,
 * 동점 구간 및 미평가 구간 내부는 편향 없는 Fisher-Yates 랜덤 셔플로 정렬됩니다.
 */
export async function findMatchingMembers(sido: string, sigungu: string, excludeId: string) {
  const admin = createAdminClient();
  if (!admin) {
    console.info("[matching] SUPABASE_SERVICE_ROLE_KEY 없음 — 알림 대상 조회를 건너뜁니다.");
    return { members: [] as MatchingMember[], skipped: true };
  }

  const { data, error } = await admin.rpc("matching_members", {
    p_sido: sido,
    p_sigungu: sigungu,
    p_exclude: excludeId,
  });

  if (error) {
    console.error(`[matching] ${error.message}`);
    return { members: [] as MatchingMember[], skipped: true };
  }

  const rawMembers = (data ?? []) as MatchingMember[];
  if (rawMembers.length === 0) {
    return { members: [] as MatchingMember[], skipped: false };
  }

  const ids = rawMembers.map((member) => member.profile_id);
  const { data: profileRows, error: profileError } = await admin
    .from("profiles")
    .select("id, status, activity_purpose, base_location")
    .in("id", ids);

  let filtered = rawMembers;
  if (!profileError && profileRows) {
    const allowedIds = new Set(
      (
        profileRows as Array<{
          id: string;
          status?: string | null;
          activity_purpose?: string | null;
          base_location?: string | null;
        }>
      )
        .filter((row) => {
          if (row.status && row.status !== "approved") return false;
          if (row.base_location === "탈퇴회원") return false;
          if (!row.activity_purpose || !isActivityPurpose(row.activity_purpose)) return true;
          return isAlimtalkTargetPurpose(row.activity_purpose);
        })
        .map((row) => row.id),
    );
    filtered = rawMembers.filter((member) => allowedIds.has(member.profile_id));
  }

  if (filtered.length === 0) {
    return { members: [] as MatchingMember[], skipped: false };
  }

  const ratingMap = await getWorkerRatingStatsMap(filtered.map((m) => m.profile_id));
  const withStats: MatchingMember[] = filtered.map((member) => ({
    ...member,
    rating_stats: ratingMap.get(member.profile_id) ?? { ...EMPTY_WORKER_RATING_STATS },
  }));

  const ranked = rankWithRandomTieBreak(
    withStats,
    (member) => member.rating_stats ?? EMPTY_WORKER_RATING_STATS,
  );

  return {
    members: ranked,
    skipped: false,
  };
}
