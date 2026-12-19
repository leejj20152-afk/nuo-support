export type WorkerRankEntry = {
  id: string;
  label: string;
  regions: string[];
  totalScore: number;
  averageScore10: number;
  ratingCount: number;
  completedCount: number;
};

export function compareWorkerRank(a: WorkerRankEntry, b: WorkerRankEntry): number {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  if (b.averageScore10 !== a.averageScore10) return b.averageScore10 - a.averageScore10;
  if (b.ratingCount !== a.ratingCount) return b.ratingCount - a.ratingCount;
  if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
  return a.label.localeCompare(b.label, "ko");
}
