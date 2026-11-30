import "server-only";

import { buildWorkerRatingStats, EMPTY_WORKER_RATING_STATS } from "@/lib/rating-utils";
import { createAdminClient } from "@/lib/supabase/admin";
import type { JobRatingRecord, WorkerRatingStats } from "@/lib/types";

const FALLBACK_REASON_PREFIX = "worker_rating:";

export function makeFallbackRatingReason(score: number, requesterId: string): string {
  return `${FALLBACK_REASON_PREFIX}${score}:${requesterId}`;
}

export function parseFallbackRatingReason(
  reason: string,
): { score: number; requesterId: string | null } | null {
  if (!reason.startsWith(FALLBACK_REASON_PREFIX)) return null;
  const parts = reason.split(":");
  const score = Number.parseInt(parts[1] ?? "", 10);
  if (!Number.isInteger(score) || score < 1 || score > 10) return null;
  return {
    score,
    requesterId: parts[2] ? parts[2] : null,
  };
}

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("job_ratings"))
  );
}

/**
 * 다수 작업자의 별점(평균·누적·건수) 및 누적 수행 완료 건수를 일괄 조회합니다.
 * - job_ratings 테이블이 존재하면 직접 집계하고,
 * - 마이그레이션 실행 전 환경에서는 point_transactions 폴백 원장 + jobs 완료 건수로 무중단 집계합니다.
 */
export async function getWorkerRatingStatsMap(
  workerIds: readonly string[],
): Promise<Map<string, WorkerRatingStats>> {
  const uniqueIds = Array.from(new Set(workerIds.filter(Boolean)));
  const result = new Map<string, WorkerRatingStats>();
  if (uniqueIds.length === 0) return result;

  for (const id of uniqueIds) {
    result.set(id, { ...EMPTY_WORKER_RATING_STATS });
  }

  const admin = createAdminClient();
  if (!admin) {
    return result;
  }

  // 1) 누적 작업 완료 건수 집계 (jobs.matched_profile_id + completed_at IS NOT NULL)
  const completedCountMap = new Map<string, number>();
  const { data: completedRows } = await admin
    .from("jobs")
    .select("matched_profile_id")
    .in("matched_profile_id", uniqueIds)
    .not("completed_at", "is", null)
    .neq("status", "cancelled");

  for (const row of (completedRows ?? []) as { matched_profile_id: string | null }[]) {
    if (!row.matched_profile_id) continue;
    completedCountMap.set(
      row.matched_profile_id,
      (completedCountMap.get(row.matched_profile_id) ?? 0) + 1,
    );
  }

  // 2) 별점 집계: job_ratings 우선 조회 -> 미생성 시 point_transactions 폴백 조회
  const sumMap = new Map<string, number>();
  const cntMap = new Map<string, number>();
  const seenJobIds = new Set<string>();

  const { data: ratingRows, error: ratingErr } = await admin
    .from("job_ratings")
    .select("job_id, worker_id, score")
    .in("worker_id", uniqueIds);

  if (!ratingErr && ratingRows) {
    for (const row of ratingRows as { job_id: string; worker_id: string; score: number }[]) {
      if (!row.worker_id || seenJobIds.has(row.job_id)) continue;
      seenJobIds.add(row.job_id);
      sumMap.set(row.worker_id, (sumMap.get(row.worker_id) ?? 0) + Number(row.score || 0));
      cntMap.set(row.worker_id, (cntMap.get(row.worker_id) ?? 0) + 1);
    }
  } else if (isMissingRelationError(ratingErr)) {
    const { data: fallbackRows } = await admin
      .from("point_transactions")
      .select("id, profile_id, job_id, reason")
      .in("profile_id", uniqueIds)
      .like("reason", `${FALLBACK_REASON_PREFIX}%`);

    for (const row of (fallbackRows ?? []) as {
      id: string;
      profile_id: string;
      job_id: string | null;
      reason: string;
    }[]) {
      const parsed = parseFallbackRatingReason(row.reason);
      if (!parsed) continue;
      const dedupKey = row.job_id ?? row.id;
      if (seenJobIds.has(dedupKey)) continue;
      seenJobIds.add(dedupKey);
      sumMap.set(row.profile_id, (sumMap.get(row.profile_id) ?? 0) + parsed.score);
      cntMap.set(row.profile_id, (cntMap.get(row.profile_id) ?? 0) + 1);
    }
  }

  for (const id of uniqueIds) {
    result.set(
      id,
      buildWorkerRatingStats({
        totalScore: sumMap.get(id) ?? 0,
        ratingCount: cntMap.get(id) ?? 0,
        completedCount: completedCountMap.get(id) ?? 0,
      }),
    );
  }

  return result;
}

export async function getSingleWorkerRatingStats(workerId: string): Promise<WorkerRatingStats> {
  if (!workerId) return { ...EMPTY_WORKER_RATING_STATS };
  const map = await getWorkerRatingStatsMap([workerId]);
  return map.get(workerId) ?? { ...EMPTY_WORKER_RATING_STATS };
}

/**
 * 의뢰 건별 평가 내역을 일괄 조회합니다.
 */
export async function getJobRatingsByJobIds(
  jobIds: readonly string[],
): Promise<Map<string, JobRatingRecord>> {
  const uniqueJobIds = Array.from(new Set(jobIds.filter(Boolean)));
  const map = new Map<string, JobRatingRecord>();
  if (uniqueJobIds.length === 0) return map;

  const admin = createAdminClient();
  if (!admin) {
    return map;
  }

  const { data, error } = await admin
    .from("job_ratings")
    .select("id, job_id, requester_id, worker_id, score, created_at")
    .in("job_id", uniqueJobIds);

  if (!error && data) {
    for (const row of data as {
      id: string;
      job_id: string;
      requester_id: string;
      worker_id: string;
      score: number;
      created_at: string;
    }[]) {
      map.set(row.job_id, {
        id: row.id,
        jobId: row.job_id,
        requesterId: row.requester_id,
        workerId: row.worker_id,
        score: Number(row.score),
        createdAt: row.created_at,
      });
    }
    return map;
  }

  if (isMissingRelationError(error)) {
    const { data: fallbackRows } = await admin
      .from("point_transactions")
      .select("id, profile_id, job_id, reason, created_at")
      .in("job_id", uniqueJobIds)
      .like("reason", `${FALLBACK_REASON_PREFIX}%`)
      .order("created_at", { ascending: true });

    for (const row of (fallbackRows ?? []) as {
      id: string;
      profile_id: string;
      job_id: string | null;
      reason: string;
      created_at: string;
    }[]) {
      if (!row.job_id || map.has(row.job_id)) continue;
      const parsed = parseFallbackRatingReason(row.reason);
      if (!parsed) continue;
      map.set(row.job_id, {
        id: row.id,
        jobId: row.job_id,
        requesterId: parsed.requesterId ?? "",
        workerId: row.profile_id,
        score: parsed.score,
        createdAt: row.created_at,
      });
    }
  }

  return map;
}
