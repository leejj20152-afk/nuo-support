import "server-only";

import { isWithinActivitySchedule, normalizeActivitySchedule } from "@/lib/activity-schedule";
import { isActivityPurpose, isPushTargetPurpose } from "@/lib/activity-purpose";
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
 * 탈퇴 처리되지 않았으며, 의뢰 요청시각(KST)이 본인 푸시 수신 요일·시간대에 포함되는 회원만 조회합니다.
 * 수신 요일·시간대를 설정하지 않았거나 유효하지 않은 회원은 매일 24시간 수신으로 간주해 포함합니다.
 *
 * 앱 푸시 알림 수신 대상 조회이므로 인원 수 제한 없이 조건에 맞는 모든 회원을 반환합니다(의뢰자 본인 제외).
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
    console.warn("[matching] 활동 요일·시간대 컬럼이 없어 모든 회원을 매일 24시간 수신(미설정)으로 간주합니다.");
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
    return isPushTargetPurpose(row.activity_purpose);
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

  return { members: filtered, skipped: false, regionMatchedCount };
}
