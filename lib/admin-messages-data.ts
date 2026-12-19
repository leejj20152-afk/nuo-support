import "server-only";

import {
  isAdminMessageCategory,
  isAdminMessageSenderRole,
  type AdminMessageCategory,
  type AdminMessageItem,
  type AdminRecipientMember,
} from "@/lib/admin-messages";
import { displayLabel } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { MemberType } from "@/lib/types";

type RawAdminMessageRow = {
  id: string;
  member_profile_id: string;
  sender_profile_id: string;
  sender_role: string;
  category: string;
  title: string;
  body: string;
  parent_id: string | null;
  broadcast_batch_id?: string | null;
  read_at: string | null;
  replied_at: string | null;
  created_at: string;
};

const MESSAGE_COLUMNS =
  "id, member_profile_id, sender_profile_id, sender_role, category, title, body, parent_id, broadcast_batch_id, read_at, replied_at, created_at";
const MESSAGE_COLUMNS_LEGACY =
  "id, member_profile_id, sender_profile_id, sender_role, category, title, body, parent_id, read_at, replied_at, created_at";

export function isAdminMessagesTableMissing(message: string, code?: string) {
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("admin_messages")
  );
}

export function isMissingBroadcastColumn(message: string, code?: string) {
  return (
    (code === "42703" || code === "PGRST204" || message.includes("broadcast_batch_id")) &&
    message.includes("broadcast_batch_id")
  );
}

type ProfileLite = {
  id: string;
  member_type: MemberType;
  company_name: string;
  contact_name: string;
};

function mapRowToItem(
  row: RawAdminMessageRow,
  profileMap: Map<string, ProfileLite>,
): AdminMessageItem {
  const member = profileMap.get(row.member_profile_id);
  const category: AdminMessageCategory = isAdminMessageCategory(row.category)
    ? row.category
    : "기타";
  const senderRole = isAdminMessageSenderRole(row.sender_role)
    ? row.sender_role
    : "member";

  const companyName = member?.company_name?.trim() ?? "";
  const contactName = member?.contact_name?.trim() ?? "";
  const memberType = member?.member_type ?? null;
  const baseLabel = member
    ? displayLabel(member.member_type, companyName, contactName)
    : "회원";
  const memberLabel =
    memberType === "company" && contactName && companyName !== contactName
      ? `${baseLabel} (${contactName})`
      : baseLabel;

  return {
    id: row.id,
    memberProfileId: row.member_profile_id,
    memberLabel,
    memberCompanyName: companyName,
    memberContactName: contactName,
    memberType,
    senderProfileId: row.sender_profile_id,
    senderRole,
    category,
    title: row.title,
    body: row.body,
    parentId: row.parent_id,
    broadcastBatchId: row.broadcast_batch_id ?? null,
    readAt: row.read_at,
    repliedAt: row.replied_at,
    createdAt: row.created_at,
  };
}

/**
 * 일반 회원의 본인 쪽지 목록 조회 (오직 member_profile_id = memberId 인 쪽지만 조회)
 */
export async function listMemberAdminMessages(
  memberId: string,
  limit = 200,
): Promise<{
  messages: AdminMessageItem[];
  unreadReceivedCount: number;
  schemaReady: boolean;
  error: string | null;
}> {
  const supabase = await createClient();
  const safeLimit = Math.min(Math.max(limit, 1), 300);

  const primary = await supabase
    .from("admin_messages")
    .select(MESSAGE_COLUMNS)
    .eq("member_profile_id", memberId)
    .order("created_at", { ascending: false })
    .limit(safeLimit);

  let rawData = (primary.data as unknown as RawAdminMessageRow[] | null) ?? null;
  let error = primary.error;

  if (error && isMissingBroadcastColumn(error.message, error.code)) {
    const legacy = await supabase
      .from("admin_messages")
      .select(MESSAGE_COLUMNS_LEGACY)
      .eq("member_profile_id", memberId)
      .order("created_at", { ascending: false })
      .limit(safeLimit);
    rawData = (legacy.data as unknown as RawAdminMessageRow[] | null) ?? null;
    error = legacy.error;
  }

  if (error) {
    if (isAdminMessagesTableMissing(error.message, error.code)) {
      return { messages: [], unreadReceivedCount: 0, schemaReady: false, error: null };
    }
    console.error(`[admin-messages] 회원 쪽지 조회 실패 (${error.message})`);
    return {
      messages: [],
      unreadReceivedCount: 0,
      schemaReady: true,
      error: "쪽지함을 불러오지 못했습니다.",
    };
  }

  const rows = rawData ?? [];
  const profileMap = new Map<string, ProfileLite>();
  const messages = rows.map((row) => mapRowToItem(row, profileMap));
  const unreadReceivedCount = messages.filter(
    (m) => m.senderRole === "admin" && !m.readAt,
  ).length;

  return { messages, unreadReceivedCount, schemaReady: true, error: null };
}

/**
 * 내 정보(/me) 진입 카드에 표시할 미확인 쪽지 배지 카운트 조회
 * - 일반 회원: 관리자가 보낸 미열람 수신 쪽지 건수 (member_profile_id = userId AND sender_role = 'admin' AND read_at IS NULL)
 * - 관리자: 회원이 보낸 미확인 건의/제안 건수 (sender_role = 'member' AND read_at IS NULL)
 */
export async function getAdminMessageUnreadSummary(viewer: {
  userId: string;
  isAdmin: boolean;
}): Promise<{
  unreadCount: number;
  totalCount: number;
  schemaReady: boolean;
}> {
  const admin = createAdminClient();
  const userClient = await createClient();
  const client = viewer.isAdmin && admin ? admin : userClient;

  if (viewer.isAdmin) {
    const [unreadRes, totalRes] = await Promise.all([
      client
        .from("admin_messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_role", "member")
        .is("read_at", null),
      client
        .from("admin_messages")
        .select("id", { count: "exact", head: true }),
    ]);

    if (unreadRes.error) {
      if (isAdminMessagesTableMissing(unreadRes.error.message, unreadRes.error.code)) {
        return { unreadCount: 0, totalCount: 0, schemaReady: false };
      }
      return { unreadCount: 0, totalCount: 0, schemaReady: true };
    }

    return {
      unreadCount: unreadRes.count ?? 0,
      totalCount: totalRes.count ?? 0,
      schemaReady: true,
    };
  }

  const [unreadRes, totalRes] = await Promise.all([
    userClient
      .from("admin_messages")
      .select("id", { count: "exact", head: true })
      .eq("member_profile_id", viewer.userId)
      .eq("sender_role", "admin")
      .is("read_at", null),
    userClient
      .from("admin_messages")
      .select("id", { count: "exact", head: true })
      .eq("member_profile_id", viewer.userId),
  ]);

  if (unreadRes.error) {
    if (isAdminMessagesTableMissing(unreadRes.error.message, unreadRes.error.code)) {
      return { unreadCount: 0, totalCount: 0, schemaReady: false };
    }
    return { unreadCount: 0, totalCount: 0, schemaReady: true };
  }

  return {
    unreadCount: unreadRes.count ?? 0,
    totalCount: totalRes.count ?? 0,
    schemaReady: true,
  };
}

/**
 * 관리자 전용 전체 쪽지·건의 게시판 목록 및 승인 회원 검색 대상 조회
 * - 전체 공지 일괄 발송 건(broadcast_batch_id가 같은 행들)은 게시판에서 1줄 대표 항목('승인회원 전체 (N명)')으로 묶어 가독성을 유지합니다.
 */
export async function listAllAdminMessagesForBoard(limit = 500): Promise<{
  messages: AdminMessageItem[];
  recipients: AdminRecipientMember[];
  schemaReady: boolean;
  error: string | null;
}> {
  const admin = createAdminClient();
  const userClient = await createClient();
  const client = admin ?? userClient;
  const safeLimit = Math.min(Math.max(limit, 1), 1500);

  const [primaryMsgRes, membersRes] = await Promise.all([
    client
      .from("admin_messages")
      .select(MESSAGE_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(safeLimit),
    client
      .from("profiles")
      .select("id, member_type, company_name, contact_name, business_number, status, is_admin, withdrawn_at, base_location")
      .is("withdrawn_at", null)
      .order("company_name", { ascending: true })
      .limit(1000),
  ]);

  let rawData = (primaryMsgRes.data as unknown as RawAdminMessageRow[] | null) ?? null;
  let msgError = primaryMsgRes.error;

  if (msgError && isMissingBroadcastColumn(msgError.message, msgError.code)) {
    const legacyMsgRes = await client
      .from("admin_messages")
      .select(MESSAGE_COLUMNS_LEGACY)
      .order("created_at", { ascending: false })
      .limit(safeLimit);
    rawData = (legacyMsgRes.data as unknown as RawAdminMessageRow[] | null) ?? null;
    msgError = legacyMsgRes.error;
  }

  if (msgError) {
    if (isAdminMessagesTableMissing(msgError.message, msgError.code)) {
      return { messages: [], recipients: [], schemaReady: false, error: null };
    }
    console.error(`[admin-messages] 관리자 게시판 조회 실패 (${msgError.message})`);
    return {
      messages: [],
      recipients: [],
      schemaReady: true,
      error: "관리자 쪽지·건의 목록을 불러오지 못했습니다.",
    };
  }

  const rawRows = rawData ?? [];
  const profileMap = new Map<string, ProfileLite>();
  const recipients: AdminRecipientMember[] = [];

  type RawMember = {
    id: string;
    member_type: MemberType;
    company_name: string;
    contact_name: string;
    business_number: string | null;
    status: string;
    is_admin: boolean;
    withdrawn_at: string | null;
    base_location: string | null;
  };

  for (const m of (membersRes.data ?? []) as RawMember[]) {
    profileMap.set(m.id, {
      id: m.id,
      member_type: m.member_type,
      company_name: m.company_name,
      contact_name: m.contact_name,
    });

    if (m.status === "approved" && !m.is_admin && !m.withdrawn_at && m.base_location !== "탈퇴회원") {
      const base = displayLabel(m.member_type, m.company_name, m.contact_name);
      const label =
        m.member_type === "freelancer"
          ? `${base} · 프리랜서`
          : m.contact_name && m.company_name.trim() !== m.contact_name.trim()
            ? `${base} (${m.contact_name.trim()})`
            : base;
      recipients.push({
        id: m.id,
        memberType: m.member_type,
        companyName: m.company_name,
        contactName: m.contact_name,
        businessNumber: m.business_number,
        label,
      });
    }
  }

  // 탈퇴 등으로 1차 회원 목록에 포함되지 않은 member_profile_id 보강 조회
  const missingIds = Array.from(
    new Set(
      rawRows
        .map((r) => r.member_profile_id)
        .filter((id) => Boolean(id) && !profileMap.has(id)),
    ),
  );
  if (missingIds.length > 0) {
    const { data: extraProfiles } = await client
      .from("profiles")
      .select("id, member_type, company_name, contact_name")
      .in("id", missingIds);
    for (const ep of (extraProfiles ?? []) as ProfileLite[]) {
      profileMap.set(ep.id, ep);
    }
  }

  // broadcast_batch_id 집계 후 동일 일괄 공지는 1줄 대표 행으로 병합
  const batchStats = new Map<string, { total: number; read: number }>();
  for (const row of rawRows) {
    const bId = row.broadcast_batch_id;
    if (!bId) continue;
    const prev = batchStats.get(bId) ?? { total: 0, read: 0 };
    prev.total += 1;
    if (row.read_at) prev.read += 1;
    batchStats.set(bId, prev);
  }

  const seenBatches = new Set<string>();
  const messages: AdminMessageItem[] = [];

  for (const row of rawRows) {
    const bId = row.broadcast_batch_id ?? null;
    if (bId) {
      if (seenBatches.has(bId)) continue;
      seenBatches.add(bId);
      const stats = batchStats.get(bId) ?? { total: 1, read: row.read_at ? 1 : 0 };
      const mapped = mapRowToItem(row, profileMap);
      messages.push({
        ...mapped,
        memberLabel: `승인회원 전체 (${stats.total}명)`,
        broadcastRecipientCount: stats.total,
        broadcastReadCount: stats.read,
      });
    } else {
      messages.push(mapRowToItem(row, profileMap));
    }
  }

  return { messages, recipients, schemaReady: true, error: null };
}
