import "server-only";

import { isWithinActivitySchedule, normalizeActivitySchedule } from "@/lib/activity-schedule";
import { isActivityPurpose, isAlimtalkTargetPurpose } from "@/lib/points-constants";
import { EMPTY_WORKER_RATING_STATS, rankWithRandomTieBreak } from "@/lib/rating-utils";
import { getWorkerRatingStatsMap } from "@/lib/ratings";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MatchingMember } from "@/lib/types";

type MemberProfileRow = {
  id: string;
  status?: string | null;
  activity_purpose?: string | null;
  base_location?: string | null;
  activity_days?: unknown;
  activity_start_hour?: unknown;
  activity_end_hour?: unknown;
};

export type MatchingResult = {
  members: MatchingMember[];
  skipped: boolean;
  /** 담당지역·목적 조건만 맞는 인원 (활동 요일·시간대 필터 전) */
  regionMatchedCount: number;
};

/**
 * 현장 시/도 + 시/군/구를 활동 가능 지역으로 둔 approved 회원이면서
 * 가입/활동 목적이 'perform'(수행 목적) 또는 'both'(모두 목적)이고
 * 탈퇴 처리되지 않았으며, 의뢰 요청시각(KST)이 본인 활동 요일·시간대에 포함되는 회원만 조회합니다.
 * 활동 요일·시간대가 없거나 유효하지 않은 회원은 담당지역이 맞아도 제외됩니다.
 *
 * 반환 목록은 평점(평균 별점 -> 누적 점수) 높은 구간이 먼저 배치되고,
 * 동점 구간 및 미평가 구간 내부는 편향 없는 Fisher-Yates 랜덤 셔플로 정렬됩니다.
 */
export async function findMatchingMembers(
  sido: string,
  sigungu: string,
  excludeId: string,
  requestAtMs: number,
): Promise<MatchingResult> {
  const empty = (skipped: boolean, regionMatchedCount = 0): MatchingResult => ({
    members: [],
    skipped,
    regionMatchedCount,
  });

  const admin = createAdminClient();
  if (!admin) {
    console.info("[matching] SUPABASE_SERVICE_ROLE_KEY 없음 — 알림 대상 조회를 건너뜁니다.");
    return empty(true);
  }
  if (!Number.isFinite(requestAtMs)) {
    console.error("[matching] 의뢰 요청시각이 유효하지 않아 알림 대상 조회를 건너뜁니다.");
    return empty(true);
  }

  const { data, error } = await admin.rpc("matching_members", {
    p_sido: sido,
    p_sigungu: sigungu,
    p_exclude: excludeId,
  });

  if (error) {
    console.error(`[matching] ${error.message}`);
    return empty(true);
  }

  const rawMembers = (data ?? []) as MatchingMember[];
  if (rawMembers.length === 0) return empty(false);

  const ids = rawMembers.map((member) => member.profile_id);
  let { data: profileRows, error: profileError } = await admin
    .from("profiles")
    .select("id, status, activity_purpose, base_location, activity_days, activity_start_hour, activity_end_hour")
    .in("id", ids);

  if (profileError && (profileError.code === "42703" || profileError.code === "PGRST204")) {
    console.warn("[matching] 활동 요일·시간대 컬럼이 없어 모든 회원을 미설정으로 간주합니다.");
    const retry = await admin
      .from("profiles")
      .select("id, status, activity_purpose, base_location")
      .in("id", ids);
    profileRows = retry.data as typeof profileRows;
    profileError = retry.error;
  }

  if (profileError || !profileRows) {
    console.error(`[matching] 회원 활동 정보 조회 실패: ${profileError?.message}`);
    return empty(true);
  }

  const rows = profileRows as MemberProfileRow[];
  const eligibleRows = rows.filter((row) => {
    if (row.status && row.status !== "approved") return false;
    if (row.base_location === "탈퇴회원") return false;
    if (!row.activity_purpose || !isActivityPurpose(row.activity_purpose)) return true;
    return isAlimtalkTargetPurpose(row.activity_purpose);
  });

  const availableIds = new Set(
    eligibleRows
      .filter((row) =>
        isWithinActivitySchedule(
          normalizeActivitySchedule(row.activity_days, row.activity_start_hour, row.activity_end_hour),
          requestAtMs,
        ),
      )
      .map((row) => row.id),
  );

  const regionMatchedCount = eligibleRows.length;
  const filtered = rawMembers.filter((member) => availableIds.has(member.profile_id));
  if (filtered.length === 0) return empty(false, regionMatchedCount);

  const ratingMap = await getWorkerRatingStatsMap(filtered.map((m) => m.profile_id));
  const withStats: MatchingMember[] = filtered.map((member) => ({
    ...member,
    rating_stats: ratingMap.get(member.profile_id) ?? { ...EMPTY_WORKER_RATING_STATS },
  }));

  const ranked = rankWithRandomTieBreak(
    withStats,
    (member) => member.rating_stats ?? EMPTY_WORKER_RATING_STATS,
  );

  return { members: ranked, skipped: false, regionMatchedCount };
}
