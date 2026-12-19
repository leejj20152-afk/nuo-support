"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  ADMIN_MESSAGE_BODY_MAX,
  ADMIN_MESSAGE_TITLE_MAX,
  isAdminMessageCategory,
  isMemberMessageCategory,
} from "@/lib/admin-messages";
import {
  isAdminMessagesTableMissing,
  isMissingBroadcastColumn,
} from "@/lib/admin-messages-data";
import { displayLabel } from "@/lib/format";
import {
  notifyAdminsOfMemberMessage,
  notifyApprovedMembersOfBroadcastMessage,
  notifyMemberOfAdminMessage,
} from "@/lib/notifications";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const BROADCAST_INSERT_CHUNK = 200;

function normalizeTitle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim();
}

function normalizeBody(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim();
}

/**
 * 일반 회원 → 관리자 건의·제안·이용문의 쪽지 발송
 * - 일반 회원이 다른 회원을 수신자로 지정할 수 없도록 member_profile_id 와 sender_profile_id 를
 *   모두 현재 로그인한 세션 사용자 ID(session.user.id)로 서버에서 강제 고정합니다.
 */
export async function sendMemberAdminMessage(input: {
  category: string;
  title: string;
  body: string;
  parentId?: string | null;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const, message: "로그인한 회원만 건의·제안을 보낼 수 있습니다." };
  }

  if (session.profile.is_admin) {
    return {
      ok: false as const,
      message: "관리자 계정은 '관리자 쪽지·건의 게시판'에서 회원에게 쪽지를 발송해 주세요.",
    };
  }

  if (session.profile.withdrawn_at || session.profile.base_location === "탈퇴회원") {
    return { ok: false as const, message: "탈퇴 처리된 계정에서는 쪽지를 보낼 수 없습니다." };
  }

  const category = typeof input.category === "string" ? input.category.trim() : "";
  if (!isMemberMessageCategory(category)) {
    return { ok: false as const, message: "분류를 선택해 주세요." };
  }

  const title = normalizeTitle(input.title);
  if (title.length < 2 || title.length > ADMIN_MESSAGE_TITLE_MAX) {
    return {
      ok: false as const,
      message: `제목은 2자 이상 ${ADMIN_MESSAGE_TITLE_MAX}자 이하로 입력해 주세요.`,
    };
  }

  const body = normalizeBody(input.body);
  if (body.length < 2 || body.length > ADMIN_MESSAGE_BODY_MAX) {
    return {
      ok: false as const,
      message: `내용은 2자 이상 ${ADMIN_MESSAGE_BODY_MAX.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`,
    };
  }

  let parentId: string | null = null;
  const supabase = await createClient();

  if (input.parentId) {
    if (!UUID_RE.test(input.parentId)) {
      return { ok: false as const, message: "연결할 원본 쪽지 정보가 올바르지 않습니다." };
    }
    // 본인(member_profile_id = session.user.id)의 쪽지에만 답장 연결 허용 (타 회원 쪽지 접근 차단)
    const { data: parentRow } = await supabase
      .from("admin_messages")
      .select("id, member_profile_id")
      .eq("id", input.parentId)
      .eq("member_profile_id", session.user.id)
      .maybeSingle();

    if (parentRow && parentRow.member_profile_id === session.user.id) {
      parentId = parentRow.id as string;
    }
  }

  const userId = session.user.id;
  const { data: inserted, error } = await supabase
    .from("admin_messages")
    .insert({
      member_profile_id: userId,
      sender_profile_id: userId,
      sender_role: "member",
      category,
      title,
      body,
      parent_id: parentId,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    if (error && isAdminMessagesTableMissing(error.message, error.code)) {
      return {
        ok: false as const,
        message:
          "쪽지 테이블이 아직 준비되지 않았습니다. Supabase SQL Editor에서 supabase/migrate-admin-messages.sql을 실행해 주세요.",
      };
    }
    console.error(`[admin-messages] 회원 쪽지 발송 실패 (${error?.message ?? "unknown"})`);
    return { ok: false as const, message: "쪽지를 전송하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  const messageId = inserted.id as string;
  const senderLabel = displayLabel(
    session.profile.member_type,
    session.profile.company_name,
    session.profile.contact_name,
  );

  after(async () => {
    await notifyAdminsOfMemberMessage({
      messageId,
      senderId: userId,
      senderLabel,
      category,
      title,
      body,
    });
  });

  revalidatePath("/me");
  revalidatePath("/me/messages");
  revalidatePath("/admin/messages");
  return { ok: true as const, id: messageId };
}

/**
 * 관리자 → 특정 회원 1명 개별 신규 쪽지 발송 또는 건의·제안 답장 발송
 * - 오직 관리자(session.profile.is_admin === true)만 호출 가능하며 일반 회원은 원천 차단됩니다.
 */
export async function sendAdminMessageToMember(input: {
  memberProfileId: string;
  category: string;
  title: string;
  body: string;
  parentId?: string | null;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 회원에게 쪽지를 발송할 수 있습니다." };
  }

  if (!UUID_RE.test(input.memberProfileId)) {
    return { ok: false as const, message: "수신할 회원을 선택해 주세요." };
  }

  const category = typeof input.category === "string" ? input.category.trim() : "";
  if (!isAdminMessageCategory(category)) {
    return { ok: false as const, message: "분류를 선택해 주세요." };
  }

  const title = normalizeTitle(input.title);
  if (title.length < 2 || title.length > ADMIN_MESSAGE_TITLE_MAX) {
    return {
      ok: false as const,
      message: `제목은 2자 이상 ${ADMIN_MESSAGE_TITLE_MAX}자 이하로 입력해 주세요.`,
    };
  }

  const body = normalizeBody(input.body);
  if (body.length < 2 || body.length > ADMIN_MESSAGE_BODY_MAX) {
    return {
      ok: false as const,
      message: `내용은 2자 이상 ${ADMIN_MESSAGE_BODY_MAX.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`,
    };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const checkClient = admin ?? supabase;

  const { data: targetMember, error: memberErr } = await checkClient
    .from("profiles")
    .select("id, is_admin, withdrawn_at, base_location")
    .eq("id", input.memberProfileId)
    .maybeSingle();

  if (memberErr || !targetMember) {
    return { ok: false as const, message: "수신 대상 회원을 찾지 못했습니다." };
  }
  if (targetMember.withdrawn_at || targetMember.base_location === "탈퇴회원") {
    return { ok: false as const, message: "탈퇴한 회원에게는 쪽지를 보낼 수 없습니다." };
  }

  let parentId: string | null = null;
  if (input.parentId) {
    if (!UUID_RE.test(input.parentId)) {
      return { ok: false as const, message: "답장 대상 쪽지 정보가 올바르지 않습니다." };
    }
    const { data: parentRow } = await checkClient
      .from("admin_messages")
      .select("id, member_profile_id, sender_role, read_at")
      .eq("id", input.parentId)
      .maybeSingle();

    if (!parentRow || parentRow.member_profile_id !== input.memberProfileId) {
      return { ok: false as const, message: "답장 대상 쪽지와 수신 회원이 일치하지 않습니다." };
    }
    parentId = parentRow.id as string;
  }

  const nowIso = new Date().toISOString();
  let insertCategory = category;
  let { data: inserted, error } = await supabase
    .from("admin_messages")
    .insert({
      member_profile_id: input.memberProfileId,
      sender_profile_id: session.user.id,
      sender_role: "admin",
      category: insertCategory,
      title,
      body,
      parent_id: parentId,
    })
    .select("id")
    .single();

  // DB 체크 제약이 아직 구 5종(전체공지 미포함)일 경우 관리자안내로 안전 폴백
  if (error && error.code === "23514" && insertCategory === "전체공지") {
    insertCategory = "관리자안내";
    const retry = await supabase
      .from("admin_messages")
      .insert({
        member_profile_id: input.memberProfileId,
        sender_profile_id: session.user.id,
        sender_role: "admin",
        category: insertCategory,
        title,
        body,
        parent_id: parentId,
      })
      .select("id")
      .single();
    inserted = retry.data;
    error = retry.error;
  }

  if (error || !inserted) {
    if (error && isAdminMessagesTableMissing(error.message, error.code)) {
      return {
        ok: false as const,
        message:
          "쪽지 테이블이 아직 준비되지 않았습니다. Supabase SQL Editor에서 supabase/migrate-admin-messages.sql을 실행해 주세요.",
      };
    }
    console.error(`[admin-messages] 관리자 쪽지 발송 실패 (${error?.message ?? "unknown"})`);
    return { ok: false as const, message: "쪽지를 발송하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }

  // 회원 원문에 대한 답장인 경우 원문의 read_at 및 replied_at을 갱신
  if (parentId) {
    const { data: parentCheck } = await supabase
      .from("admin_messages")
      .select("read_at")
      .eq("id", parentId)
      .maybeSingle();

    await supabase
      .from("admin_messages")
      .update({
        read_at: (parentCheck?.read_at as string | null) ?? nowIso,
        replied_at: nowIso,
      })
      .eq("id", parentId);
  }

  const messageId = inserted.id as string;
  const isReply = Boolean(parentId);

  after(async () => {
    await notifyMemberOfAdminMessage({
      messageId,
      memberProfileId: input.memberProfileId,
      category,
      title,
      body,
      isReply,
    });
  });

  revalidatePath("/admin/messages");
  revalidatePath("/me");
  revalidatePath("/me/messages");
  return { ok: true as const, id: messageId };
}

/**
 * 관리자 → 승인 회원 전체 일괄 공지 쪽지 발송
 * - 오직 관리자(session.profile.is_admin === true)만 실행 가능합니다.
 * - 승인 완료(status = 'approved')이고 탈퇴하지 않은 일반 회원 전원에게 동일 broadcast_batch_id로 쪽지를 생성하고,
 *   전체 대상에게 웹 푸시 알림을 발송합니다.
 */
export async function sendAdminBroadcastMessage(input: {
  category: string;
  title: string;
  body: string;
}) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile?.is_admin) {
    return { ok: false as const, message: "관리자만 전체 공지 쪽지를 발송할 수 있습니다." };
  }

  const category = typeof input.category === "string" ? input.category.trim() : "";
  if (!isAdminMessageCategory(category)) {
    return { ok: false as const, message: "분류를 선택해 주세요." };
  }

  const title = normalizeTitle(input.title);
  if (title.length < 2 || title.length > ADMIN_MESSAGE_TITLE_MAX) {
    return {
      ok: false as const,
      message: `제목은 2자 이상 ${ADMIN_MESSAGE_TITLE_MAX}자 이하로 입력해 주세요.`,
    };
  }

  const body = normalizeBody(input.body);
  if (body.length < 2 || body.length > ADMIN_MESSAGE_BODY_MAX) {
    return {
      ok: false as const,
      message: `내용은 2자 이상 ${ADMIN_MESSAGE_BODY_MAX.toLocaleString("ko-KR")}자 이하로 입력해 주세요.`,
    };
  }

  const supabase = await createClient();
  const admin = createAdminClient();
  const queryClient = admin ?? supabase;

  const { data: approvedRows, error: membersError } = await queryClient
    .from("profiles")
    .select("id, base_location")
    .eq("status", "approved")
    .eq("is_admin", false)
    .is("withdrawn_at", null);

  if (membersError) {
    console.error(`[admin-messages] 전체 공지 대상 조회 실패 (${membersError.message})`);
    return { ok: false as const, message: "승인 회원 목록을 조회하지 못했습니다." };
  }

  const recipientIds = (approvedRows ?? [])
    .filter((r) => r.id && r.base_location !== "탈퇴회원")
    .map((r) => r.id as string);

  if (recipientIds.length === 0) {
    return { ok: false as const, message: "발송할 승인 회원이 없습니다." };
  }

  const batchId = randomUUID();
  const senderId = session.user.id;
  let effectiveCategory = category;
  let useBroadcastColumn = true;
  let insertedCount = 0;

  for (let i = 0; i < recipientIds.length; i += BROADCAST_INSERT_CHUNK) {
    const chunkIds = recipientIds.slice(i, i + BROADCAST_INSERT_CHUNK);
    const buildPayload = (cat: string, withBatch: boolean) =>
      chunkIds.map((memberId) => ({
        member_profile_id: memberId,
        sender_profile_id: senderId,
        sender_role: "admin" as const,
        category: cat,
        title,
        body,
        ...(withBatch ? { broadcast_batch_id: batchId } : {}),
      }));

    let { error: chunkErr } = await supabase
      .from("admin_messages")
      .insert(buildPayload(effectiveCategory, useBroadcastColumn));

    if (chunkErr && isMissingBroadcastColumn(chunkErr.message, chunkErr.code)) {
      useBroadcastColumn = false;
      const retryCol = await supabase
        .from("admin_messages")
        .insert(buildPayload(effectiveCategory, false));
      chunkErr = retryCol.error;
    }

    if (chunkErr && chunkErr.code === "23514" && effectiveCategory === "전체공지") {
      effectiveCategory = "관리자안내";
      const retryCat = await supabase
        .from("admin_messages")
        .insert(buildPayload(effectiveCategory, useBroadcastColumn));
      chunkErr = retryCat.error;
    }

    if (chunkErr) {
      if (isAdminMessagesTableMissing(chunkErr.message, chunkErr.code)) {
        return {
          ok: false as const,
          message:
            "쪽지 테이블이 아직 준비되지 않았습니다. Supabase SQL Editor에서 supabase/migrate-admin-messages.sql을 실행해 주세요.",
        };
      }
      console.error(`[admin-messages] 전체 공지 일괄 발송 실패 (${chunkErr.message})`);
      return { ok: false as const, message: "전체 공지 쪽지 발송 중 오류가 발생했습니다." };
    }

    insertedCount += chunkIds.length;
  }

  after(async () => {
    await notifyApprovedMembersOfBroadcastMessage({
      batchId,
      recipientIds,
      category,
      title,
      body,
    });
  });

  revalidatePath("/admin/messages");
  revalidatePath("/me");
  revalidatePath("/me/messages");
  return {
    ok: true as const,
    batchId,
    sentCount: insertedCount,
  };
}

/**
 * 수신 쪽지 열람 시각(read_at) 갱신
 * - 일반 회원: 본인이 수신한 관리자 발송 쪽지(member_profile_id = auth.uid() AND sender_role = 'admin')만 갱신
 * - 관리자: 회원이 보낸 쪽지(sender_role = 'member')만 갱신
 */
export async function markAdminMessageAsRead(messageId: string) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return { ok: false as const };
  }
  if (!UUID_RE.test(messageId)) {
    return { ok: false as const };
  }

  const supabase = await createClient();
  const isAdmin = session.profile.is_admin;
  const nowIso = new Date().toISOString();

  // 1차: SECURITY DEFINER RPC(mark_admin_message_read) 호출
  const rpcRes = await supabase.rpc("mark_admin_message_read", {
    p_message_id: messageId,
  });

  if (rpcRes.error) {
    // RPC 미반영 또는 폴백 처리 (권한 조건 엄격 검증 후 갱신)
    const admin = createAdminClient();
    if (isAdmin) {
      await supabase
        .from("admin_messages")
        .update({ read_at: nowIso })
        .eq("id", messageId)
        .eq("sender_role", "member")
        .is("read_at", null);
    } else if (admin) {
      await admin
        .from("admin_messages")
        .update({ read_at: nowIso })
        .eq("id", messageId)
        .eq("member_profile_id", session.user.id)
        .eq("sender_role", "admin")
        .is("read_at", null);
    }
  }

  revalidatePath("/me");
  revalidatePath("/me/messages");
  if (isAdmin) {
    revalidatePath("/admin/messages");
  }
  return { ok: true as const, readAt: nowIso };
}
