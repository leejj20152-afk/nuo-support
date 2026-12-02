export const MEMBER_REPORT_STATUSES = ["pending", "reviewing", "resolved"] as const;

export type MemberReportStatus = (typeof MEMBER_REPORT_STATUSES)[number];

export function isMemberReportStatus(value: string): value is MemberReportStatus {
  return (MEMBER_REPORT_STATUSES as readonly string[]).includes(value);
}
