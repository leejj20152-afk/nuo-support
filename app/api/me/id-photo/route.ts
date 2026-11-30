import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { ID_PHOTO_BUCKET, uploadIdPhotoForUser } from "@/lib/id-photo";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import type { IdPhotoKind } from "@/lib/types";

export async function POST(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) {
    return NextResponse.json({ ok: false, message: "서비스 설정이 필요합니다." }, { status: 503 });
  }
  if (!session.user || !session.profile) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, message: "업로드 요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const entry = formData.get("file");
  if (!(entry instanceof File)) {
    return NextResponse.json({ ok: false, message: "업로드할 파일을 선택해 주세요." }, { status: 400 });
  }

  const rawKind = String(formData.get("photoKind") ?? "id_photo");
  if (session.profile.member_type === "freelancer" && rawKind !== "id_photo") {
    return NextResponse.json(
      {
        ok: false,
        message: "프리랜서 회원은 업체 로고로 대체할 수 없으며 본인 증명사진만 등록할 수 있습니다.",
      },
      { status: 400 },
    );
  }

  const photoKind: IdPhotoKind =
    session.profile.member_type === "company" && rawKind === "company_logo"
      ? "company_logo"
      : "id_photo";

  const uploaded = await uploadIdPhotoForUser(session.user.id, entry, {
    memberType: session.profile.member_type,
    photoKind,
  });
  if (!uploaded.ok) {
    return NextResponse.json({ ok: false, message: uploaded.message }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ok: false, message: "서버 설정이 필요합니다." }, { status: 503 });
  }

  const previousPath = session.profile.id_photo_path;
  let { error: updateError } = await admin
    .from("profiles")
    .update({ id_photo_path: uploaded.path, id_photo_kind: photoKind })
    .eq("id", session.user.id);

  if (
    updateError &&
    (updateError.code === "42703" ||
      updateError.code === "PGRST204" ||
      updateError.message.includes("id_photo_kind"))
  ) {
    const retry = await admin
      .from("profiles")
      .update({ id_photo_path: uploaded.path })
      .eq("id", session.user.id);
    updateError = retry.error;
  }

  if (updateError) {
    await admin.storage.from(ID_PHOTO_BUCKET).remove([uploaded.path]).catch(() => undefined);
    const missingCol =
      updateError.code === "42703" ||
      updateError.code === "PGRST204" ||
      updateError.message.includes("id_photo_path");
    return NextResponse.json(
      {
        ok: false,
        message: missingCol
          ? "DB에 증명사진 컬럼(id_photo_path)이 아직 반영되지 않았습니다. supabase/migrate-id-photo.sql을 실행해 주세요."
          : "이미지 정보 저장에 실패했습니다.",
      },
      { status: 500 },
    );
  }

  if (previousPath && previousPath !== uploaded.path) {
    await admin.storage.from(ID_PHOTO_BUCKET).remove([previousPath]).catch(() => undefined);
  }

  revalidatePath("/me");
  revalidatePath("/admin");

  return NextResponse.json({
    ok: true,
    bytes: uploaded.bytes,
    photoKind,
    message: photoKind === "company_logo" ? "업체 로고가 등록되었습니다." : "증명사진이 등록되었습니다.",
  });
}
