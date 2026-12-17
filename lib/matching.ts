import "server-only";

import { isWithinActivitySchedule, normalizeActivitySchedule } from "@/lib/activity-schedule";
import { isActivityPurpose, isPushTargetPurpose } from "@/lib/activity-purpose";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MatchingMember, MemberType } from "@/lib/types";

type MemberProfileRow = {
  id: string;
  member_type?: MemberType | null;
  company_name?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  status?: string | null;
  activity_purpose?: string | null;
  base_location?: string | null;
  withdrawn_at?: string | null;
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

const PROFILE_QUERY_CHUNK = 100;

function isMissingColumnError(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "42703" || error.code === "PGRST204";
}

async function fetchProfileRowsInChunks(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  ids: string[],
): Promise<{ rows: MemberProfileRow[] | null; error: { message: string } | null }> {
  const selectCandidates = [
    "id, member_type, company_name, contact_name, phone, status, activity_purpose, base_location, withdrawn_at, activity_days, activity_start_hour, activity_end_hour",
    "id, member_type, company_name, contact_name, phone, status, activity_purpose, base_location, activity_days, activity_start_hour, activity_end_hour",
    "id, member_type, company_name, contact_name, phone, status, activity_purpose, base_location",
  ];

  for (let candidateIdx = 0; candidateIdx < selectCandidates.length; candidateIdx += 1) {
    const columns = selectCandidates[candidateIdx];
    const collected: MemberProfileRow[] = [];
    let missingColumn = false;

    for (let i = 0; i < ids.length; i += PROFILE_QUERY_CHUNK) {
      const chunk = ids.slice(i, i + PROFILE_QUERY_CHUNK);
      const { data, error } = await admin.from("profiles").select(columns).in("id", chunk);
      if (error) {
        if (isMissingColumnError(error) && candidateIdx < selectCandidates.length - 1) {
          console.warn(`[matching] 일부 프로필 컬럼(${error.message}) 미반영 — 하위 호환 조회로 전환합니다.`);
          missingColumn = true;
          break;
        }
        return { rows: null, error };
      }
      collected.push(...((data ?? []) as unknown as MemberProfileRow[]));
    }

    if (!missingColumn) {
      return { rows: collected, error: null };
    }
  }

  return { rows: [], error: null };
}

/**
 * 현장 시/도 + 시/군/구를 활동 가능 지역으로 둔 approved 회원이면서
 * 가입/활동 목적이 'perform'(수행 목적) 또는 'both'(모두 목적)이고
 * 탈퇴 처리되지 않았으며, 의뢰 요청시각(KST)이 본인 푸시 수신 요일·시간대에 포함되는 회원만 조회합니다.
 * 수신 요일·시간대를 설정하지 않았거나 유효하지 않은 회원은 매일 24시간 수신으로 간주해 포함합니다.
 *
 * 앱 푸시 알림 수신 대상 조회이므로 인원 수 제한 없이 조건에 맞는 모든 회원을 반환하며,
 * 의뢰자 본인(excludeId)은 RPC 및 서버 필터 양쪽에서 반드시 제외합니다.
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

  const cleanExcludeId = excludeId.trim() || null;

  let rawMembers: MatchingMember[] = [];
  const { data, error } = await admin.rpc("matching_members", {
    p_sido: sido,
    p_sigungu: sigungu,
    p_exclude: cleanExcludeId,
  });

  if (!error) {
    const seen = new Set<string>();
    for (const member of (data ?? []) as MatchingMember[]) {
      if (!member?.profile_id) continue;
      // 의뢰자 본인 이중 제외 및 중복 제거
      if (cleanExcludeId && member.profile_id === cleanExcludeId) continue;
      if (seen.has(member.profile_id)) continue;
      seen.add(member.profile_id);
      rawMembers.push(member);
    }
  } else {
    console.warn(`[matching] matching_members RPC 실패(${error.message}) — profile_regions 직접 조회로 폴백합니다.`);
    const { data: regionRows, error: regionError } = await admin
      .from("profile_regions")
      .select("profile_id")
      .eq("sido", sido)
      .eq("sigungu", sigungu);

    if (regionError) {
      console.error(`[matching] 지역 담당자 폴백 조회 실패: ${regionError.message}`);
      return empty(true);
    }

    const regionIds = [
      ...new Set(
        (regionRows ?? [])
          .map((row) => row.profile_id as string)
          .filter((id) => Boolean(id) && id !== cleanExcludeId),
      ),
    ];
    rawMembers = regionIds.map((id) => ({
      profile_id: id,
      member_type: "company",
      company_name: "",
      contact_name: "",
      phone: "",
    }));
  }

  if (rawMembers.length === 0) return empty(false);

  const ids = rawMembers.map((member) => member.profile_id);
  const { rows: profileRows, error: profileError } = await fetchProfileRowsInChunks(admin, ids);

  if (profileError || !profileRows) {
    console.error(`[matching] 회원 활동 정보 조회 실패: ${profileError?.message}`);
    return empty(true);
  }

  const profileMap = new Map<string, MemberProfileRow>();
  for (const row of profileRows) {
    profileMap.set(row.id, row);
  }

  const eligibleRows = profileRows.filter((row) => {
    if (cleanExcludeId && row.id === cleanExcludeId) return false;
    if (row.status && row.status !== "approved") return false;
    if (row.withdrawn_at || row.base_location === "탈퇴회원") return false;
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
  const filtered = rawMembers
    .filter((member) => (!cleanExcludeId || member.profile_id !== cleanExcludeId) && availableIds.has(member.profile_id))
    .map((member) => {
      const profile = profileMap.get(member.profile_id);
      if (!profile) return member;
      return {
        ...member,
        member_type: profile.member_type ?? member.member_type,
        company_name: profile.company_name ?? member.company_name,
        contact_name: profile.contact_name ?? member.contact_name,
        phone: profile.phone ?? member.phone,
      };
    });

  if (filtered.length === 0) return empty(false, regionMatchedCount);

  return { members: filtered, skipped: false, regionMatchedCount };
}
