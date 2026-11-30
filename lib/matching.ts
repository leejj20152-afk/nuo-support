import "server-only";

import { isAlimtalkTargetPurpose, isActivityPurpose } from "@/lib/points-constants";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MatchingMember } from "@/lib/types";

/**
 * 현장 시/도 + 시/군/구를 활동 가능 지역으로 둔 approved 회원이면서
 * 가입/활동 목적이 'perform'(수행 목적) 또는 'both'(모두 목적)인 회원만 조회합니다.
 * ('request' 의뢰 목적만 선택한 회원은 알림톡 발송 대상에서 제외)
 * 전화번호가 포함되므로 서비스 롤 키로만 호출합니다.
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

  // DB RPC가 구버전이더라도 'request'(의뢰 목적) 회원이 알림톡 대상에 섞이지 않도록 이중 검증합니다.
  const ids = rawMembers.map((member) => member.profile_id);
  const { data: purposes, error: purposeError } = await admin
    .from("profiles")
    .select("id, activity_purpose")
    .in("id", ids);

  if (purposeError || !purposes) {
    return { members: rawMembers, skipped: false };
  }

  const allowedIds = new Set(
    (purposes as Array<{ id: string; activity_purpose?: string | null }>)
      .filter((row) => {
        if (!row.activity_purpose || !isActivityPurpose(row.activity_purpose)) return true;
        return isAlimtalkTargetPurpose(row.activity_purpose);
      })
      .map((row) => row.id),
  );

  return {
    members: rawMembers.filter((member) => allowedIds.has(member.profile_id)),
    skipped: false,
  };
}
