export type DirectTradeBuyerCandidate = {
  id: string;
  label: string;
  region: string;
  note?: string;
};

export type DirectTradeRatingRecord = {
  score: number;
  comment: string | null;
  createdAt: string;
  isAutoRated: boolean;
};

export type DirectTradeSellerRatingStats = {
  average: number;
  count: number;
};

export function formatDirectTradeRatingAverage(average: number) {
  return average.toFixed(1);
}
