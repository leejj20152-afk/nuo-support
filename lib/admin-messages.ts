import type { MemberType } from "@/lib/types";

export const MEMBER_MESSAGE_CATEGORIES = [
  "건의사항",
  "제안사항",
  "이용문의",
  "기타",
] as const;

export const ADMIN_MESSAGE_CATEGORIES = [
  "건의사항",
  "제안사항",
  "이용문의",
  "관리자안내",
  "전체공지",
  "기타",
] as const;

export type MemberMessageCategory = (typeof MEMBER_MESSAGE_CATEGORIES)[number];
export type AdminMessageCategory = (typeof ADMIN_MESSAGE_CATEGORIES)[number];

export const ADMIN_MESSAGE_SENDER_ROLES = ["member", "admin"] as const;
export type AdminMessageSenderRole = (typeof ADMIN_MESSAGE_SENDER_ROLES)[number];

export const ADMIN_MESSAGE_TITLE_MAX = 100;
export const ADMIN_MESSAGE_BODY_MAX = 2000;

export type AdminMessageItem = {
  id: string;
  memberProfileId: string;
  memberLabel: string;
  memberCompanyName: string;
  memberContactName: string;
  memberType: MemberType | null;
  senderProfileId: string;
  senderRole: AdminMessageSenderRole;
  category: AdminMessageCategory;
  title: string;
  body: string;
  parentId: string | null;
  broadcastBatchId: string | null;
  broadcastRecipientCount?: number | null;
  broadcastReadCount?: number | null;
  readAt: string | null;
  repliedAt: string | null;
  createdAt: string;
};

export type AdminRecipientMember = {
  id: string;
  memberType: MemberType;
  companyName: string;
  contactName: string;
  businessNumber: string | null;
  label: string;
};

export type AdminMessageStatusBadgeKind = "unread" | "read" | "replied";

export function isMemberMessageCategory(value: unknown): value is MemberMessageCategory {
  return (
    typeof value === "string" &&
    (MEMBER_MESSAGE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isAdminMessageCategory(value: unknown): value is AdminMessageCategory {
  return (
    typeof value === "string" &&
    (ADMIN_MESSAGE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isAdminMessageSenderRole(value: unknown): value is AdminMessageSenderRole {
  return (
    typeof value === "string" &&
    (ADMIN_MESSAGE_SENDER_ROLES as readonly string[]).includes(value)
  );
}

/**
 * 쪽지 상태 판별:
 * - 회원 발송 건(senderRole === 'member'): repliedAt이 있으면 '답변완료', readAt이 있으면 '확인', 없으면 '미확인'
 * - 관리자 발송/답장/전체공지 건(senderRole === 'admin'): 회원이 읽었으면(readAt) '확인', 아직 안 읽었으면 '미확인'
 */
export function resolveAdminMessageStatus(
  msg: Pick<
    AdminMessageItem,
    "senderRole" | "readAt" | "repliedAt" | "broadcastBatchId" | "broadcastReadCount"
  >,
): AdminMessageStatusBadgeKind {
  if (msg.senderRole === "member" && msg.repliedAt) {
    return "replied";
  }
  if (msg.broadcastBatchId && typeof msg.broadcastReadCount === "number") {
    return msg.broadcastReadCount > 0 ? "read" : "unread";
  }
  if (msg.readAt) {
    return "read";
  }
  return "unread";
}

export function adminMessageStatusLabel(status: AdminMessageStatusBadgeKind): string {
  if (status === "replied") return "답변완료";
  if (status === "read") return "확인";
  return "미확인";
}
