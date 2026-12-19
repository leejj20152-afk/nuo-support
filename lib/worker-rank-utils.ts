export type WorkerRankEntry = {
  id: string;
  label: string;
  regions: string[];
  logoUrl: string | null;
  phone: string | null;
  totalScore: number;
  averageScore10: number;
  ratingCount: number;
  completedCount: number;
};

export type WorkerRankSort = "total" | "average";

export function compareWorkerRank(a: WorkerRankEntry, b: WorkerRankEntry): number {
  return compareWorkerRankBy(a, b, "total");
}

export function compareWorkerRankBy(a: WorkerRankEntry, b: WorkerRankEntry, sort: WorkerRankSort): number {
  if (sort === "average") {
    if (b.averageScore10 !== a.averageScore10) return b.averageScore10 - a.averageScore10;
    if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
    return a.label.localeCompare(b.label, "ko");
  }

  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  if (b.averageScore10 !== a.averageScore10) return b.averageScore10 - a.averageScore10;
  if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
  if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
  return a.label.localeCompare(b.label, "ko");
}
