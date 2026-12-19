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

function isCompanyLogo(memberType: string | null, kind: string | null, path: string) {
  if (memberType === "freelancer") return false;
  return kind === "company_logo" || path.includes("/company-logo-");
}

export async function GET(
  _request: Request,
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
  if (session.profile.status !== "approved" && !session.profile.is_admin) {
    return NextResponse.json({ ok: false, message: "승인된 회원만 작업자 로고를 볼 수 있습니다." }, { status: 403 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: "스토리지 조회 설정이 필요합니다." }, { status: 503 });
  }

  const primary = await admin
    .from("profiles")
    .select("id, status, member_type, withdrawn_at, id_photo_path, id_photo_kind")
    .eq("id", profileId)
    .maybeSingle();

  let target = primary.data as {
    id: string;
    status: string;
    member_type: string | null;
    withdrawn_at: string | null;
    id_photo_path: string | null;
    id_photo_kind?: string | null;
  } | null;
  let targetError = primary.error;

  if (
    targetError &&
    (targetError.code === "42703" ||
      targetError.code === "PGRST204" ||
      targetError.message.includes("id_photo_kind") ||
      targetError.message.includes("withdrawn_at"))
  ) {
    const fallback = await admin
      .from("profiles")
      .select("id, status, member_type, id_photo_path")
      .eq("id", profileId)
      .maybeSingle();
    target = fallback.data
      ? {
          ...(fallback.data as {
            id: string;
            status: string;
            member_type: string | null;
            id_photo_path: string | null;
          }),
          withdrawn_at: null,
        }
      : null;
    targetError = fallback.error;
  }

  if (targetError) {
    if (
      targetError.code === "42703" ||
      targetError.code === "PGRST204" ||
      targetError.message.includes("id_photo_path")
    ) {
      return NextResponse.json({ ok: false, message: "로고 컬럼 마이그레이션이 필요합니다." }, { status: 404 });
    }
    return NextResponse.json({ ok: false, message: "프로필 조회에 실패했습니다." }, { status: 500 });
  }

  const photoPath = typeof target?.id_photo_path === "string" ? target.id_photo_path.trim() : "";
  if (
    !target ||
    target.status !== "approved" ||
    target.withdrawn_at ||
    !photoPath ||
    !isCompanyLogo(target.member_type, target.id_photo_kind ?? null, photoPath)
  ) {
    return NextResponse.json({ ok: false, message: "등록된 업체 로고가 없습니다." }, { status: 404 });
  }

  const { data: fileBlob, error: downloadError } = await admin.storage.from(ID_PHOTO_BUCKET).download(photoPath);

  if (downloadError || !fileBlob) {
    return NextResponse.json({ ok: false, message: "업체 로고 파일을 불러오지 못했습니다." }, { status: 404 });
  }

  const arrayBuffer = await fileBlob.arrayBuffer();
  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": fileBlob.type || mimeFromPath(photoPath),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
