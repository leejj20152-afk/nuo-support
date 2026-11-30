import { NextResponse } from "next/server";
import { ID_PHOTO_BUCKET } from "@/lib/id-photo";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string) {
  return UUID_RE.test(value);
}

function mimeFromPath(path: string) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export async function GET(
  request: Request,
  context: { params: Promise<{ profileId: string }> },
) {
  const { profileId } = await context.params;
  if (!isUuid(profileId)) {
    return NextResponse.json({ ok: false, message: "잘못된 프로필 요청입니다." }, { status: 400 });
  }

  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) {
    return NextResponse.json({ ok: false, message: "서비스 설정이 필요합니다." }, { status: 503 });
  }
  if (!session.user || !session.profile) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: "스토리지 조회 설정이 필요합니다." }, { status: 503 });
  }

  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id, status, id_photo_path")
    .eq("id", profileId)
    .maybeSingle();

  if (targetError) {
    if (
      targetError.code === "42703" ||
      targetError.code === "PGRST204" ||
      targetError.message.includes("id_photo_path")
    ) {
      return NextResponse.json({ ok: false, message: "증명사진 컬럼 마이그레이션이 필요합니다." }, { status: 404 });
    }
    return NextResponse.json({ ok: false, message: "프로필 조회에 실패했습니다." }, { status: 500 });
  }

  if (!target || !target.id_photo_path) {
    return NextResponse.json({ ok: false, message: "등록된 증명사진이 없습니다." }, { status: 404 });
  }

  const isAdmin = session.profile.is_admin;
  const isSelf = session.user.id === profileId;

  let allowed = isAdmin || isSelf;

  if (!allowed) {
    // 승인 상태 기반 접근 제어:
    // 의뢰자 본인도 승인 완료 상태이고, 매칭된 작업자도 승인 완료 상태이며, 실제 매칭 건이 존재할 때만 허용
    if (session.profile.status === "approved" && target.status === "approved") {
      const url = new URL(request.url);
      const jobId = url.searchParams.get("jobId");

      let query = admin
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("requester_id", session.user.id)
        .eq("matched_profile_id", profileId)
        .eq("status", "matched");

      if (jobId && isUuid(jobId)) {
        query = query.eq("id", jobId);
      }

      const { count } = await query;
      if ((count ?? 0) > 0) {
        allowed = true;
      }
    }
  }

  if (!allowed) {
    return NextResponse.json(
      { ok: false, message: "관리자, 본인 또는 매칭된 의뢰자만 증명사진을 열람할 수 있습니다." },
      { status: 403 },
    );
  }

  const { data: fileBlob, error: downloadError } = await admin.storage
    .from(ID_PHOTO_BUCKET)
    .download(target.id_photo_path);

  if (downloadError || !fileBlob) {
    return NextResponse.json({ ok: false, message: "증명사진 파일을 불러오지 못했습니다." }, { status: 404 });
  }

  const arrayBuffer = await fileBlob.arrayBuffer();
  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": fileBlob.type || mimeFromPath(target.id_photo_path),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
