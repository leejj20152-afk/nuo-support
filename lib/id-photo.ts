import "server-only";

import { ID_PHOTO_HARD_MAX_BYTES, isAllowedAdImageMime } from "@/lib/image-optimizer";
import { createAdminClient } from "@/lib/supabase/admin";
import type { IdPhotoKind, MemberType } from "@/lib/types";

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

/**
 * 외부 네이티브 라이브러리 없이 JPEG / PNG / WebP 바이너리 헤더에서 가로·세로 픽셀 크기를 추출합니다.
 */
export function readImageDimensions(
  bytes: Uint8Array,
  ext: "jpg" | "png" | "webp",
): { width: number; height: number } | null {
  if (ext === "png") {
    if (bytes.length < 24) return null;
    const width =
      ((bytes[16] << 24) >>> 0) + (bytes[17] << 16) + (bytes[18] << 8) + bytes[19];
    const height =
      ((bytes[20] << 24) >>> 0) + (bytes[21] << 16) + (bytes[22] << 8) + bytes[23];
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (ext === "jpg") {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0x01) {
        offset += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;

      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (segLen < 2 || offset + 2 + segLen > bytes.length) break;

      if (
        marker === 0xc0 ||
        marker === 0xc1 ||
        marker === 0xc2 ||
        marker === 0xc3 ||
        marker === 0xc5 ||
        marker === 0xc6 ||
        marker === 0xc7 ||
        marker === 0xc9 ||
        marker === 0xca ||
        marker === 0xcb ||
        marker === 0xcd ||
        marker === 0xce ||
        marker === 0xcf
      ) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset += 2 + segLen;
    }
    return null;
  }

  if (ext === "webp") {
    if (bytes.length < 30) return null;
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const bits =
        bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | ((bytes[24] << 24) >>> 0);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === "VP8X") {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return width > 0 && height > 0 ? { width, height } : null;
    }
  }

  return null;
}

export async function validateIdPhotoFile(
  file: File,
  options?: { memberType?: MemberType; photoKind?: IdPhotoKind },
) {
  const memberType = options?.memberType;
  const photoKind: IdPhotoKind = options?.photoKind ?? "id_photo";

  // 핵심 정책: 프리랜서는 업체 로고 대체를 허용하지 않으며 본인 증명사진만 가능
  if (memberType === "freelancer" && photoKind !== "id_photo") {
    return {
      ok: false as const,
      message: "프리랜서 회원은 업체 로고로 대체할 수 없으며 본인 증명사진만 등록할 수 있습니다.",
    };
  }

  if (!isAllowedAdImageMime(file.type)) {
    return { ok: false as const, message: "JPG, PNG, WEBP 형식의 이미지만 업로드할 수 있습니다." };
  }
  if (file.size <= 0 || file.size > ID_PHOTO_HARD_MAX_BYTES) {
    return {
      ok: false as const,
      message: "이미지 용량은 512KB 이하여야 합니다. (자동 최적화 후 다시 시도해 주세요.)",
    };
  }

  const uint8 = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageFormat(uint8);
  if (!detected) {
    return { ok: false as const, message: "유효한 이미지 파일(JPG/PNG/WEBP)이 아닙니다." };
  }

  const dims = readImageDimensions(uint8, detected.ext);
  if (memberType === "freelancer" && dims) {
    const ratio = dims.width / dims.height;
    if (dims.width < 120 || dims.height < 160 || ratio < 0.52 || ratio > 0.96) {
      return {
        ok: false as const,
        message:
          "프리랜서 회원은 세로 규격(3:4 등)의 본인 증명사진만 등록할 수 있습니다. 로고·배너·가로 사진은 차단됩니다.",
      };
    }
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

export async function uploadIdPhotoForUser(
  userId: string,
  file: File,
  options?: { memberType?: MemberType; photoKind?: IdPhotoKind },
) {
  const checked = await validateIdPhotoFile(file, options);
  if (!checked.ok) return checked;

  const admin = createAdminClient();
  if (!admin) {
    return {
      ok: false as const,
      message: "스토리지 저장 서버 설정이 준비되지 않았습니다.",
    };
  }

  await ensureIdPhotoBucket();

  const prefix = options?.photoKind === "company_logo" ? "company-logo" : "id-photo";
  const objectPath = `${userId}/${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${checked.detected.ext}`;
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
      message: "이미지 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }

  return {
    ok: true as const,
    path: objectPath,
    bytes: checked.bytes.byteLength,
  };
}
