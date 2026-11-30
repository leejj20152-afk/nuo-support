import "server-only";

import { ID_PHOTO_HARD_MAX_BYTES, isAllowedAdImageMime } from "@/lib/image-optimizer";
import { createAdminClient } from "@/lib/supabase/admin";

export const ID_PHOTO_BUCKET = "id-photos";

export function detectImageFormat(bytes: Uint8Array): { mime: string; ext: "jpg" | "png" | "webp" } | null {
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

export async function validateIdPhotoFile(file: File) {
  if (!isAllowedAdImageMime(file.type)) {
    return { ok: false as const, message: "JPG, PNG, WEBP 형식의 증명사진만 업로드할 수 있습니다." };
  }
  if (file.size <= 0 || file.size > ID_PHOTO_HARD_MAX_BYTES) {
    return {
      ok: false as const,
      message: "증명사진 용량은 512KB 이하여야 합니다. (자동 최적화 후 다시 시도해 주세요.)",
    };
  }
  const uint8 = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageFormat(uint8);
  if (!detected) {
    return { ok: false as const, message: "유효한 이미지 파일(JPG/PNG/WEBP)이 아닙니다." };
  }
  return { ok: true as const, bytes: uint8, detected };
}

let idPhotoBucketChecked = false;

export async function ensureIdPhotoBucket() {
  if (idPhotoBucketChecked) return;
  const admin = createAdminClient();
  if (!admin) return;

  const { data: existing } = await admin.storage.getBucket(ID_PHOTO_BUCKET);
  if (!existing) {
    await admin.storage.createBucket(ID_PHOTO_BUCKET, {
      public: false,
      fileSizeLimit: ID_PHOTO_HARD_MAX_BYTES,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    });
  }
  idPhotoBucketChecked = true;
}

export async function uploadIdPhotoForUser(userId: string, file: File) {
  const checked = await validateIdPhotoFile(file);
  if (!checked.ok) return checked;

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false as const,
      message: "스토리지 저장 서버 설정이 준비되지 않았습니다.",
    };
  }

  await ensureIdPhotoBucket();

  const objectPath = `${userId}/id-photo-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${checked.detected.ext}`;
  const { error: uploadError } = await admin.storage
    .from(ID_PHOTO_BUCKET)
    .upload(objectPath, checked.bytes, {
      contentType: checked.detected.mime,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadError) {
    console.error(`[id-photo] 업로드 실패: ${uploadError.message}`);
    return {
      ok: false as const,
      message: "증명사진 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  return {
    ok: true as const,
    path: objectPath,
    bytes: checked.bytes.byteLength,
  };
}
