import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { MatchingMember } from "@/lib/types";

/**
 * 현장 시/도 + 시/군/구를 활동 가능 지역으로 둔 approved 회원만 조회합니다.
 * SQL 원본은 public.matching_members 입니다.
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

  return { members: (data ?? []) as MatchingMember[], skipped: false };
}
