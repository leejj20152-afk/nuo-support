import { NextResponse } from "next/server";
import { partnerUploadAllowed } from "@/lib/partner-ads";
import { getMyAdPermission } from "@/lib/ads";
import {
  BANNER_HARD_MAX_BYTES,
  DETAIL_HARD_MAX_BYTES,
  isAllowedAdImageMime,
} from "@/lib/image-optimizer";
import { getSessionContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "ad-media";

function detectImageFormat(bytes: Uint8Array): { mime: string; ext: "jpg" | "png" | "webp" } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: "image/png", ext: "png" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

let bucketChecked = false;

async function ensureAdBucket() {
  if (bucketChecked) return;
  const admin = createAdminClient();
  if (!admin) return;

  const { data: existing } = await admin.storage.getBucket(BUCKET_NAME);
  if (!existing) {
    await admin.storage.createBucket(BUCKET_NAME, {
      public: true,
      fileSizeLimit: DETAIL_HARD_MAX_BYTES,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    });
  }
  bucketChecked = true;
}

export async function POST(request: Request) {
  const session = await getSessionContext({ includeRegions: false });
  if (!session.configured) {
    return NextResponse.json({ ok: false, message: "Supabase 설정이 필요합니다." }, { status: 503 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, message: "업로드 요청 형식이 올바르지 않습니다." }, { status: 400 });
  }

  const partnerTokenRaw = formData.get("partnerToken");
  const partnerToken = typeof partnerTokenRaw === "string" ? partnerTokenRaw : "";
  const partnerAccess = partnerToken ? await partnerUploadAllowed(partnerToken) : null;
  if (partnerToken && !partnerAccess) {
    return NextResponse.json(
      { ok: false, message: "게재 기간이 아니거나 편집 링크가 올바르지 않습니다." },
      { status: 403 },
    );
  }

  if (!partnerAccess) {
    if (!session.user || !session.profile) {
      return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
    }
    const isAdmin = session.profile.is_admin;
    if (!isAdmin) {
      const perm = await getMyAdPermission(session.user.id);
      if (!perm.active) {
        return NextResponse.json(
          { ok: false, message: "관리자 또는 유효한 광고 권한이 부여된 회원만 업로드할 수 있습니다." },
          { status: 403 },
        );
      }
    }
  }

  const kind = formData.get("kind");
  if (kind !== "banner" && kind !== "detail") {
    return NextResponse.json({ ok: false, message: "이미지 구분(banner/detail)이 올바르지 않습니다." }, { status: 400 });
  }

  const entry = formData.get("file");
  if (!(entry instanceof File)) {
    return NextResponse.json({ ok: false, message: "첨부된 이미지 파일이 없습니다." }, { status: 400 });
  }

  if (!isAllowedAdImageMime(entry.type)) {
    return NextResponse.json(
      { ok: false, message: "JPG, PNG, WEBP 형식만 업로드할 수 있습니다." },
      { status: 400 },
    );
  }

  const maxBytes = kind === "banner" ? BANNER_HARD_MAX_BYTES : DETAIL_HARD_MAX_BYTES;
  if (entry.size <= 0 || entry.size > maxBytes) {
    const limitLabel = kind === "banner" ? "350KB(권장 200KB 이하)" : "1MB";
    return NextResponse.json(
      { ok: false, message: `이미지 용량이 기준(${limitLabel})을 초과했습니다.` },
      { status: 400 },
    );
  }

  const arrayBuffer = await entry.arrayBuffer();
  const uint8 = new Uint8Array(arrayBuffer);
  const detected = detectImageFormat(uint8);
  if (!detected) {
    return NextResponse.json(
      { ok: false, message: "유효한 이미지 파일(JPG/PNG/WEBP)이 아닙니다." },
      { status: 400 },
    );
  }

  await ensureAdBucket();

  const admin = createAdminClient();
  const userClient = await createClient();
  const storageClient = admin ?? userClient;

  const folder = kind === "banner" ? "banners" : "details";
  const ownerFolder = partnerAccess ? `partner/${partnerAccess.linkId}` : session.user?.id;
  if (!ownerFolder) {
    return NextResponse.json({ ok: false, message: "로그인이 필요합니다." }, { status: 401 });
  }
  const objectPath = `${folder}/${ownerFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${detected.ext}`;

  const { error: uploadError } = await storageClient.storage
    .from(BUCKET_NAME)
    .upload(objectPath, uint8, {
      contentType: detected.mime,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      {
        ok: false,
        message:
          uploadError.message.includes("Bucket not found")
            ? "Storage 버킷(ad-media)이 아직 생성되지 않았습니다. supabase/migrate-ads.sql을 실행해 주세요."
            : "이미지 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 500 },
    );
  }

  const { data: publicData } = storageClient.storage.from(BUCKET_NAME).getPublicUrl(objectPath);
  return NextResponse.json({
    ok: true,
    url: publicData.publicUrl,
    bytes: uint8.byteLength,
  });
}
