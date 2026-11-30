import { NextResponse } from "next/server";
import { getVapidPublicKey } from "@/lib/push";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

type SubscriptionBody = {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
};

function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET() {
  const publicKey = getVapidPublicKey();
  return NextResponse.json({ ok: Boolean(publicKey), publicKey });
}

export async function POST(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user || !session.profile) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }

  let body: SubscriptionBody;
  try {
    body = (await request.json()) as SubscriptionBody;
  } catch {
    return NextResponse.json({ ok: false, message: "요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const p256dh = body.keys?.p256dh;
  const auth = body.keys?.auth;
  if (!isPushEndpoint(body.endpoint) || typeof p256dh !== "string" || typeof auth !== "string") {
    return NextResponse.json({ ok: false, message: "푸시 구독 정보가 올바르지 않습니다." }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: "푸시 설정이 준비되지 않았습니다." }, { status: 503 });
  }

  // 같은 기기에서 다른 계정으로 로그인하면 구독 소유자를 현재 계정으로 옮깁니다.
  const { error } = await admin.from("push_subscriptions").upsert(
    {
      profile_id: session.user.id,
      endpoint: body.endpoint,
      p256dh: p256dh.slice(0, 512),
      auth: auth.slice(0, 512),
      user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    console.error(`[push:subscribe] 저장 실패 (${error.message})`);
    return NextResponse.json({ ok: false, message: "푸시 알림 등록에 실패했습니다." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.user) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }

  let endpoint: unknown;
  try {
    endpoint = ((await request.json()) as SubscriptionBody).endpoint;
  } catch {
    endpoint = null;
  }
  if (!isPushEndpoint(endpoint)) {
    return NextResponse.json({ ok: false, message: "구독 정보가 없습니다." }, { status: 400 });
  }

  const admin = createAdminClient();
  if (admin) {
    await admin
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", endpoint)
      .eq("profile_id", session.user.id);
  }
  return NextResponse.json({ ok: true });
}
