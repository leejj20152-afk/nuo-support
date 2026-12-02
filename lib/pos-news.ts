export const POS_NEWS_VISIBLE_ROWS = 5;
export const POS_NEWS_ROLL_MS = 5000;

export type PosNewsItem = {
  id: string;
  title: string;
  tag: string | null;
  linkUrl: string | null;
  active: boolean;
  sortOrder: number;
};

export type PosNewsTickerItem = Pick<PosNewsItem, "id" | "title" | "tag" | "linkUrl">;
