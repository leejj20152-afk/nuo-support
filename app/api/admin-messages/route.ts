import { NextResponse } from "next/server";
import {
  sendAdminBroadcastMessage,
  sendAdminMessageToMember,
  sendMemberAdminMessage,
} from "@/app/actions/admin-messages";
import {
  listAllAdminMessagesForBoard,
  listMemberAdminMessages,
} from "@/lib/admin-messages-data";
import { getSessionContext } from "@/lib/session";

export async function GET() {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) {
    return NextResponse.json(
      { ok: false, message: "Supabase 설정이 필요합니다." },
      { status: 503 },
    );
  }
  if (!session.user || !session.profile) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 },
    );
  }

  if (session.profile.is_admin) {
    const listed = await listAllAdminMessagesForBoard(500);
    return NextResponse.json({
      ok: true,
      role: "admin",
      messages: listed.messages,
      schemaReady: listed.schemaReady,
    });
  }

  // 일반 회원은 오직 본인(session.user.id) 쪽지만 조회 가능
  const listed = await listMemberAdminMessages(session.user.id, 200);
  return NextResponse.json({
    ok: true,
    role: "member",
    messages: listed.messages,
    unreadReceivedCount: listed.unreadReceivedCount,
    schemaReady: listed.schemaReady,
  });
}

export async function POST(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) {
    return NextResponse.json(
      { ok: false, message: "Supabase 설정이 필요합니다." },
      { status: 503 },
    );
  }
  if (!session.user || !session.profile) {
    return NextResponse.json(
      { ok: false, message: "로그인이 필요합니다." },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { ok: false, message: "요청 형식이 올바르지 않습니다." },
        { status: 400 },
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, message: "요청 본문을 해석하지 못했습니다." },
      { status: 400 },
    );
  }

  if (session.profile.is_admin) {
    if (body.mode === "broadcast" || body.broadcast === true) {
      const broadcastRes = await sendAdminBroadcastMessage({
        category: typeof body.category === "string" ? body.category : "",
        title: typeof body.title === "string" ? body.title : "",
        body: typeof body.body === "string" ? body.body : "",
      });
      if (!broadcastRes.ok) {
        return NextResponse.json(
          { ok: false, message: broadcastRes.message },
          { status: 400 },
        );
      }
      return NextResponse.json({
        ok: true,
        batchId: broadcastRes.batchId,
        sentCount: broadcastRes.sentCount,
      });
    }

    const result = await sendAdminMessageToMember({
      memberProfileId:
        typeof body.memberProfileId === "string" ? body.memberProfileId : "",
      category: typeof body.category === "string" ? body.category : "",
      title: typeof body.title === "string" ? body.title : "",
      body: typeof body.body === "string" ? body.body : "",
      parentId: typeof body.parentId === "string" ? body.parentId : null,
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, message: result.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, id: result.id });
  }

  // 일반 회원이 전체 공지나 타 회원에게 쪽지 전송을 시도하면 원천 차단
  if (
    body.mode === "broadcast" ||
    body.broadcast === true ||
    (typeof body.memberProfileId === "string" &&
      body.memberProfileId.trim() !== "" &&
      body.memberProfileId !== session.user.id)
  ) {
    return NextResponse.json(
      { ok: false, message: "회원 간 쪽지 또는 전체 공지 전송은 허용되지 않습니다." },
      { status: 403 },
    );
  }

  const result = await sendMemberAdminMessage({
    category: typeof body.category === "string" ? body.category : "",
    title: typeof body.title === "string" ? body.title : "",
    body: typeof body.body === "string" ? body.body : "",
    parentId: typeof body.parentId === "string" ? body.parentId : null,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, id: result.id });
}
