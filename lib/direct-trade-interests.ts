export const DIRECT_TRADE_INTEREST_NOTE_MAX = 120;

export type DirectTradeInterestViewerState = {
  applied: boolean;
};

export type DirectTradeInterestItem = {
  id: string;
  buyerId: string;
  buyerLabel: string;
  buyerRegion: string;
  buyerHasLogo: boolean;
  phone: string;
  note: string;
  createdAt: string;
  sequence: number;
};
