import "server-only";

import { displayLabel, shortSido } from "@/lib/format";
import { parseFallbackRatingReason } from "@/lib/ratings";
import { SIDO_ORDER, type Sido } from "@/lib/regions";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MemberType } from "@/lib/types";
import { compareWorkerRank, type WorkerRankEntry } from "@/lib/worker-rank-utils";

export type { WorkerRankEntry };

const PAGE_SIZE = 1000;
const IN_CHUNK = 100;
const PROFILE_RANK_COLUMNS =
  "id, member_type, company_name, contact_name, phone, id_photo_path, id_photo_kind";
const PROFILE_RANK_COLUMNS_FALLBACK = "id, member_type, company_name, contact_name, phone";

type RankProfileRow = {
  id: string;
  member_type: MemberType;
  company_name: string;
  contact_name: string;
  phone: string | null;
  id_photo_path?: string | null;
  id_photo_kind?: string | null;
};

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    Boolean(error.message?.includes("job_ratings"))
  );
}

function isMissingPhotoColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    Boolean(error.message?.includes("id_photo_path") || error.message?.includes("id_photo_kind"))
  );
}

function canonicalSido(value: string): Sido | null {
  const trimmed = value.trim();
  if ((SIDO_ORDER as readonly string[]).includes(trimmed)) return trimmed as Sido;
  return SIDO_ORDER.find((sido) => shortSido(sido) === trimmed) ?? null;
}

function isCompanyLogo(profile: RankProfileRow): boolean {
  const photoPath =
    typeof profile.id_photo_path === "string" && profile.id_photo_path.trim().length > 0
      ? profile.id_photo_path.trim()
      : null;
  if (!photoPath || profile.member_type === "freelancer") return false;
  return profile.id_photo_kind === "company_logo" || photoPath.includes("/company-logo-");
}

function normalizeRankPhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits : null;
}

async function fetchAllPages<T>(
  load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>,
): Promise<{ rows: T[]; error: string | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await load(from, from + PAGE_SIZE - 1);
    if (error) return { rows, error: error.message ?? "조회 실패" };
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { rows, error: null };
  }
}

async function canViewWorkerRankings(): Promise<boolean> {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) return false;
  return session.profile.status === "approved" || Boolean(session.profile.is_admin);
}

/**
 * 승인된 회원 중 별점 평가가 1건 이상인 작업자만 순위 데이터로 집계합니다.
 * 로그인·승인(또는 관리자)된 요청에만 내려 주며, 이메일·사업자번호는 조회하지 않습니다.
 * 로고는 업체 로고가 등록된 경우에만 앱 내부 URL로 전달하고, 증명사진 원본 경로는 포함하지 않습니다.
 * profiles.points 는 가입 포인트 지갑이므로 누적 점수에 합산하지 않습니다.
 * 누적 점수는 job_ratings.score(10점 만점) 합계를 사용하고, profiles.rating_total_score 캐시는 원본과 어긋날 수 있어 순위에 쓰지 않습니다.
 */
export async function listRatedWorkerRankings(): Promise<{
  workers: WorkerRankEntry[];
  error: string | null;
}> {
  if (!(await canViewWorkerRankings())) {
    return { workers: [], error: null };
  }

  const admin = createAdminClient();
  if (!admin) return { workers: [], error: "순위 조회 설정이 준비되지 않았습니다." };

  let profilesResult = await fetchAllPages<RankProfileRow>((from, to) =>
    admin
      .from("profiles")
      .select(PROFILE_RANK_COLUMNS)
      .eq("status", "approved")
      .is("withdrawn_at", null)
      .neq("base_location", "탈퇴회원")
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (profilesResult.error && isMissingPhotoColumnError({ message: profilesResult.error })) {
    profilesResult = await fetchAllPages<RankProfileRow>((from, to) =>
      admin
        .from("profiles")
        .select(PROFILE_RANK_COLUMNS_FALLBACK)
        .eq("status", "approved")
        .is("withdrawn_at", null)
        .neq("base_location", "탈퇴회원")
        .order("id", { ascending: true })
        .range(from, to),
    );
  }
  if (profilesResult.error) {
    console.error("[rankings] 승인 회원 조회 실패:", profilesResult.error);
    return { workers: [], error: "작업자 순위를 불러오지 못했습니다." };
  }

  const approved = profilesResult.rows;
  if (approved.length === 0) return { workers: [], error: null };
  const approvedIds = new Set(approved.map((row) => row.id));

  const sumMap = new Map<string, number>();
  const countMap = new Map<string, number>();
  const seenJobs = new Set<string>();

  const ratingsPage = await fetchAllPages<{ job_id: string; worker_id: string; score: number }>((from, to) =>
    admin.from("job_ratings").select("job_id, worker_id, score").order("job_id", { ascending: true }).range(from, to),
  );

  if (!ratingsPage.error) {
    for (const row of ratingsPage.rows) {
      if (!row.worker_id || !approvedIds.has(row.worker_id) || seenJobs.has(row.job_id)) continue;
      const score = Number(row.score);
      if (!Number.isFinite(score) || score < 1 || score > 10) continue;
      seenJobs.add(row.job_id);
      sumMap.set(row.worker_id, (sumMap.get(row.worker_id) ?? 0) + score);
      countMap.set(row.worker_id, (countMap.get(row.worker_id) ?? 0) + 1);
    }
  } else if (isMissingRelationError({ message: ratingsPage.error })) {
    const fallback = await fetchAllPages<{
      id: string;
      profile_id: string;
      job_id: string | null;
      reason: string;
    }>((from, to) =>
      admin
        .from("point_transactions")
        .select("id, profile_id, job_id, reason")
        .like("reason", "worker_rating:%")
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (fallback.error) {
      console.error("[rankings] 별점 폴백 조회 실패:", fallback.error);
      return { workers: [], error: "작업자 순위를 불러오지 못했습니다." };
    }
    for (const row of fallback.rows) {
      if (!approvedIds.has(row.profile_id)) continue;
      const parsed = parseFallbackRatingReason(row.reason);
      if (!parsed) continue;
      const dedupKey = row.job_id ?? row.id;
      if (seenJobs.has(dedupKey)) continue;
      seenJobs.add(dedupKey);
      sumMap.set(row.profile_id, (sumMap.get(row.profile_id) ?? 0) + parsed.score);
      countMap.set(row.profile_id, (countMap.get(row.profile_id) ?? 0) + 1);
    }
  } else {
    console.error("[rankings] 별점 조회 실패:", ratingsPage.error);
    return { workers: [], error: "작업자 순위를 불러오지 못했습니다." };
  }

  const ratedIds = approved.map((row) => row.id).filter((id) => (countMap.get(id) ?? 0) > 0);
  if (ratedIds.length === 0) return { workers: [], error: null };

  const completedCountMap = new Map<string, number>();
  for (let i = 0; i < ratedIds.length; i += IN_CHUNK) {
    const chunk = ratedIds.slice(i, i + IN_CHUNK);
    const completed = await fetchAllPages<{ matched_profile_id: string | null }>((from, to) =>
      admin
        .from("jobs")
        .select("matched_profile_id")
        .in("matched_profile_id", chunk)
        .not("completed_at", "is", null)
        .neq("status", "cancelled")
        .order("id", { ascending: true })
        .range(from, to),
    );
    if (completed.error) {
      console.error("[rankings] 완료 건수 조회 실패:", completed.error);
      return { workers: [], error: "작업자 순위를 불러오지 못했습니다." };
    }
    for (const row of completed.rows) {
      if (!row.matched_profile_id) continue;
      completedCountMap.set(row.matched_profile_id, (completedCountMap.get(row.matched_profile_id) ?? 0) + 1);
    }
  }

  const regionMap = new Map<string, string[]>();
  for (let i = 0; i < ratedIds.length; i += IN_CHUNK) {
    const chunk = ratedIds.slice(i, i + IN_CHUNK);
    const { data, error } = await admin.from("profile_regions").select("profile_id, sido").in("profile_id", chunk);
    if (error) {
      console.error("[rankings] 활동 지역 조회 실패:", error.message);
      return { workers: [], error: "작업자 순위를 불러오지 못했습니다." };
    }
    for (const row of (data ?? []) as { profile_id: string; sido: string }[]) {
      const sido = canonicalSido(row.sido);
      if (!sido) continue;
      const current = regionMap.get(row.profile_id) ?? [];
      if (!current.includes(sido)) current.push(sido);
      regionMap.set(row.profile_id, current);
    }
  }

  const profileMap = new Map(approved.map((row) => [row.id, row]));
  const workers: WorkerRankEntry[] = ratedIds.map((id) => {
    const profile = profileMap.get(id)!;
    const ratingCount = countMap.get(id) ?? 0;
    const totalScore = sumMap.get(id) ?? 0;
    const regions = (regionMap.get(id) ?? []).sort(
      (a, b) => SIDO_ORDER.indexOf(a as Sido) - SIDO_ORDER.indexOf(b as Sido),
    );
    return {
      id,
      label: displayLabel(profile.member_type, profile.company_name, profile.contact_name),
      regions,
      logoUrl: isCompanyLogo(profile) ? `/api/rank-logo/${id}` : null,
      phone: normalizeRankPhone(profile.phone),
      totalScore,
      averageScore10: ratingCount > 0 ? totalScore / ratingCount : 0,
      ratingCount,
      completedCount: completedCountMap.get(id) ?? 0,
    };
  });

  workers.sort(compareWorkerRank);
  return { workers, error: null };
}
