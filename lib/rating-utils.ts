import type { WorkerRatingStats } from "@/lib/types";

export const RATING_MIN_SCORE = 1;
export const RATING_MAX_SCORE = 10;

export const EMPTY_WORKER_RATING_STATS: WorkerRatingStats = {
  totalScore: 0,
  ratingCount: 0,
  averageScore10: 0,
  averageStars5: 0,
  completedCount: 0,
};

export function buildWorkerRatingStats(input: {
  totalScore?: number | null;
  ratingCount?: number | null;
  completedCount?: number | null;
}): WorkerRatingStats {
  const ratingCount = Math.max(0, Math.trunc(Number(input.ratingCount ?? 0) || 0));
  const totalScore = ratingCount > 0 ? Math.max(0, Math.trunc(Number(input.totalScore ?? 0) || 0)) : 0;
  const completedCount = Math.max(0, Math.trunc(Number(input.completedCount ?? 0) || 0));

  if (ratingCount === 0) {
    return {
      totalScore: 0,
      ratingCount: 0,
      averageScore10: 0,
      averageStars5: 0,
      completedCount,
    };
  }

  const rawAvg10 = totalScore / ratingCount;
  const averageScore10 = Math.round(rawAvg10 * 100) / 100;
  const averageStars5 = Math.round((rawAvg10 / 2) * 100) / 100;

  return {
    totalScore,
    ratingCount,
    averageScore10,
    averageStars5,
    completedCount,
  };
}

/**
 * 10점 만점 점수(반 개 = 1점)를 별 5개 기준 수치로 변환합니다. (예: 9 -> 4.5, 10 -> 5.0)
 */
export function score10ToStars5(score10: number): number {
  return Math.round((score10 / 2) * 10) / 10;
}

export function formatStars5(stars5: number): string {
  return stars5.toFixed(1);
}

export function formatScore10(score10: number): string {
  return Number.isInteger(score10) ? String(score10) : score10.toFixed(1);
}

/**
 * 작업자 평점 내림차순 비교기 (높은 평점이 위로 정렬)
 * 1순위: 평가 보유 여부 (평가 있는 회원 우선)
 * 2순위: 평균 점수(totalScore / ratingCount) 정확 분수 비교
 * 3순위: 누적 점수(totalScore) 내림차순
 * 4순위: 평가 건수(ratingCount) 내림차순
 * 5순위: 누적 수행 건수(completedCount) 내림차순
 */
export function compareWorkerRatingDesc(a: WorkerRatingStats, b: WorkerRatingStats): number {
  const aRated = a.ratingCount > 0 ? 1 : 0;
  const bRated = b.ratingCount > 0 ? 1 : 0;
  if (aRated !== bRated) return bRated - aRated;

  if (a.ratingCount > 0 && b.ratingCount > 0) {
    const crossDiff = b.totalScore * a.ratingCount - a.totalScore * b.ratingCount;
    if (crossDiff !== 0) return crossDiff > 0 ? 1 : -1;

    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
  }

  if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
  return 0;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function randomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const array = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let value = 0;
    do {
      globalThis.crypto.getRandomValues(array);
      value = array[0]!;
    } while (value >= limit);
    return value % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/**
 * 편향 없는 Fisher-Yates 셔플
 */
export function shuffleUnbiased<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * 알림톡 발송 인원 제한 시:
 * 1) 평점(평균 별점 -> 누적 점수)이 높은 구간부터 우선 대상자로 먼저 선발하고,
 * 2) 남은 발송 인원 수만큼 동점 구간 또는 미평가 구간에서 편향 없는 공정 랜덤 추첨으로 최종 대상을 확정합니다.
 */
export function selectHighRatedThenRandom<T>(
  candidates: readonly T[],
  requestedCount: number,
  getStats: (item: T) => WorkerRatingStats,
): T[] {
  const target = Math.max(0, Math.trunc(requestedCount));
  if (target === 0 || candidates.length === 0) return [];
  if (target >= candidates.length) {
    // 전체 발송 시에도 평점 높은 순(동점 구간은 랜덤)으로 정렬 반환
    return rankWithRandomTieBreak(candidates, getStats);
  }

  return rankWithRandomTieBreak(candidates, getStats).slice(0, target);
}

/**
 * 후보자 전체를 (평균 별점 내림차순 -> 누적 점수 내림차순) 티어로 그룹화한 뒤,
 * 동일 점수 구간 및 미평가 구간 내부를 Fisher-Yates 랜덤 셔플해 공정 순위를 산출합니다.
 */
export function rankWithRandomTieBreak<T>(
  candidates: readonly T[],
  getStats: (item: T) => WorkerRatingStats,
): T[] {
  type Bucket = {
    rated: boolean;
    num: number; // 약분된 분자 (평균 비교용)
    den: number; // 약분된 분모
    totalScore: number;
    items: T[];
  };

  const bucketMap = new Map<string, Bucket>();

  for (const item of candidates) {
    const stats = getStats(item);
    if (stats.ratingCount <= 0 || stats.totalScore <= 0) {
      const key = "unrated";
      let bucket = bucketMap.get(key);
      if (!bucket) {
        bucket = { rated: false, num: 0, den: 1, totalScore: 0, items: [] };
        bucketMap.set(key, bucket);
      }
      bucket.items.push(item);
    } else {
      const d = gcd(stats.totalScore, stats.ratingCount);
      const num = stats.totalScore / d;
      const den = stats.ratingCount / d;
      const key = `rated:${num}/${den}:sum:${stats.totalScore}`;
      let bucket = bucketMap.get(key);
      if (!bucket) {
        bucket = {
          rated: true,
          num,
          den,
          totalScore: stats.totalScore,
          items: [],
        };
        bucketMap.set(key, bucket);
      }
      bucket.items.push(item);
    }
  }

  const buckets = Array.from(bucketMap.values()).sort((a, b) => {
    if (a.rated !== b.rated) return a.rated ? -1 : 1;
    if (!a.rated && !b.rated) return 0;
    const cross = b.num * a.den - a.num * b.den;
    if (cross !== 0) return cross > 0 ? 1 : -1;
    return b.totalScore - a.totalScore;
  });

  const ranked: T[] = [];
  for (const bucket of buckets) {
    ranked.push(...shuffleUnbiased(bucket.items));
  }
  return ranked;
}
