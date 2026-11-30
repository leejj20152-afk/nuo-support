export const ALLOWED_AD_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedAdImageMime = (typeof ALLOWED_AD_IMAGE_TYPES)[number];

export const BANNER_RECOMMENDED_WIDTH = 1200;
export const BANNER_RECOMMENDED_HEIGHT = 360;
export const BANNER_TARGET_BYTES = 200 * 1024;
export const BANNER_HARD_MAX_BYTES = 350 * 1024;

export const DETAIL_MAX_WIDTH = 1200;
export const DETAIL_MAX_HEIGHT = 2400;
export const DETAIL_TARGET_BYTES = 680 * 1024;
export const DETAIL_HARD_MAX_BYTES = 1024 * 1024;

export const ID_PHOTO_WIDTH = 600;
export const ID_PHOTO_HEIGHT = 800;
export const ID_PHOTO_TARGET_BYTES = 180 * 1024;
export const ID_PHOTO_HARD_MAX_BYTES = 512 * 1024;

export const MAX_RAW_INPUT_BYTES = 15 * 1024 * 1024;
export const MAX_DETAIL_IMAGE_COUNT = 5;

export type OptimizedImageResult =
  | {
      ok: true;
      file: File;
      width: number;
      height: number;
      bytes: number;
    }
  | {
      ok: false;
      message: string;
    };

export function isAllowedAdImageMime(mime: string): mime is AllowedAdImageMime {
  return (ALLOWED_AD_IMAGE_TYPES as readonly string[]).includes(mime);
}

export function formatKilobytes(bytes: number) {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("이미지를 읽지 못했습니다."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

async function encodeWithinTarget(
  canvas: HTMLCanvasElement,
  targetBytes: number,
  hardMaxBytes: number,
): Promise<{ blob: Blob; ext: "webp" | "jpg" } | null> {
  const qualities = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38];
  const formats: Array<{ mime: "image/webp" | "image/jpeg"; ext: "webp" | "jpg" }> = [
    { mime: "image/webp", ext: "webp" },
    { mime: "image/jpeg", ext: "jpg" },
  ];

  for (const format of formats) {
    let smallest: Blob | null = null;
    for (const quality of qualities) {
      const blob = await canvasToBlob(canvas, format.mime, quality);
      if (!blob || blob.type !== format.mime) break;
      smallest = blob;
      if (blob.size <= targetBytes) {
        return { blob, ext: format.ext };
      }
    }
    if (smallest && smallest.size <= hardMaxBytes) {
      return { blob: smallest, ext: format.ext };
    }
  }
  return null;
}

export async function optimizeAdImage(
  file: File,
  kind: "banner" | "detail",
): Promise<OptimizedImageResult> {
  if (!isAllowedAdImageMime(file.type)) {
    return {
      ok: false,
      message: "JPG, PNG, WEBP 형식의 이미지만 첨부할 수 있습니다.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, message: "빈 이미지 파일입니다." };
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    return {
      ok: false,
      message: "원본 파일 크기가 너무 큽니다. 15MB 이하 이미지를 선택해 주세요.",
    };
  }

  let img: HTMLImageElement;
  try {
    img = await loadHtmlImage(file);
  } catch {
    return { ok: false, message: "손상되었거나 지원하지 않는 이미지입니다." };
  }

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW < 40 || srcH < 40) {
    return { ok: false, message: "이미지 해상도가 너무 작습니다." };
  }

  if (kind === "banner") {
    const candidateWidths = [BANNER_RECOMMENDED_WIDTH, 1000, 860];
    const targetRatio = BANNER_RECOMMENDED_WIDTH / BANNER_RECOMMENDED_HEIGHT;
    const srcRatio = srcW / srcH;

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (srcRatio > targetRatio) {
      sw = Math.round(srcH * targetRatio);
      sx = Math.round((srcW - sw) / 2);
    } else if (srcRatio < targetRatio) {
      sh = Math.round(srcW / targetRatio);
      sy = Math.round((srcH - sh) / 2);
    }

    for (const maxWidth of candidateWidths) {
      const outW = Math.min(maxWidth, sw);
      const outH = Math.max(90, Math.round(outW / targetRatio));
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return { ok: false, message: "브라우저 이미지 처리기를 열지 못했습니다." };

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      const encoded = await encodeWithinTarget(canvas, BANNER_TARGET_BYTES, BANNER_HARD_MAX_BYTES);
      if (encoded && encoded.blob.size <= BANNER_TARGET_BYTES) {
        const cleanBase = file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "banner";
        const outFile = new File([encoded.blob], `${cleanBase}.${encoded.ext}`, {
          type: encoded.blob.type,
        });
        return { ok: true, file: outFile, width: outW, height: outH, bytes: outFile.size };
      }
      if (encoded && maxWidth === candidateWidths[candidateWidths.length - 1]) {
        const cleanBase = file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "banner";
        const outFile = new File([encoded.blob], `${cleanBase}.${encoded.ext}`, {
          type: encoded.blob.type,
        });
        return { ok: true, file: outFile, width: outW, height: outH, bytes: outFile.size };
      }
    }

    return {
      ok: false,
      message: "배너 이미지를 200KB 수준으로 압축하지 못했습니다. 다른 이미지를 시도해 주세요.",
    };
  }

  // 상세 랜딩 이미지: 가로 최대 1200px 기준 비율 유지 리사이즈 + 500KB~1MB 이하 압축
  const candidateMaxWidths = [DETAIL_MAX_WIDTH, 1024, 880];
  for (const capW of candidateMaxWidths) {
    let scale = 1;
    if (srcW > capW) scale = Math.min(scale, capW / srcW);
    if (srcH * scale > DETAIL_MAX_HEIGHT) scale = Math.min(scale, DETAIL_MAX_HEIGHT / srcH);

    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, message: "브라우저 이미지 처리기를 열지 못했습니다." };

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, srcW, srcH, 0, 0, outW, outH);

    const encoded = await encodeWithinTarget(canvas, DETAIL_TARGET_BYTES, DETAIL_HARD_MAX_BYTES);
    if (encoded) {
      const cleanBase = file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "detail";
      const outFile = new File([encoded.blob], `${cleanBase}.${encoded.ext}`, {
        type: encoded.blob.type,
      });
      return { ok: true, file: outFile, width: outW, height: outH, bytes: outFile.size };
    }
  }

  return {
    ok: false,
    message: "상세 이미지를 1MB 이하로 압축하지 못했습니다. 다른 이미지를 선택해 주세요.",
  };
}

/**
 * 업체 관계자 증명사진 최적화 (권장 3:4 세로 비율, 최대 600×800px, 목표 180KB / 최대 512KB)
 */
export async function optimizeIdPhoto(file: File): Promise<OptimizedImageResult> {
  if (!isAllowedAdImageMime(file.type)) {
    return {
      ok: false,
      message: "JPG, PNG, WEBP 형식의 증명사진만 첨부할 수 있습니다.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, message: "빈 이미지 파일입니다." };
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    return {
      ok: false,
      message: "원본 파일 크기가 너무 큽니다. 15MB 이하 이미지를 선택해 주세요.",
    };
  }

  let img: HTMLImageElement;
  try {
    img = await loadHtmlImage(file);
  } catch {
    return { ok: false, message: "손상되었거나 지원하지 않는 이미지입니다." };
  }

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW < 80 || srcH < 80) {
    return { ok: false, message: "증명사진 해상도가 너무 작습니다. (최소 80×80px 이상)" };
  }

  // 3:4 세로 증명사진 비율로 중앙 크롭 후 고화질 리사이즈
  const targetRatio = ID_PHOTO_WIDTH / ID_PHOTO_HEIGHT;
  const srcRatio = srcW / srcH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > targetRatio) {
    sw = Math.round(srcH * targetRatio);
    sx = Math.round((srcW - sw) / 2);
  } else if (srcRatio < targetRatio) {
    sh = Math.round(srcW / targetRatio);
    // 인물 사진은 상단(얼굴)이 잘리지 않도록 약간 위쪽 중심으로 크롭
    sy = Math.round((srcH - sh) * 0.25);
  }

  const candidateWidths = [ID_PHOTO_WIDTH, 480, 360];
  for (const maxWidth of candidateWidths) {
    const outW = Math.min(maxWidth, sw);
    const outH = Math.max(120, Math.round(outW / targetRatio));
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, message: "브라우저 이미지 처리기를 열지 못했습니다." };

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    const encoded = await encodeWithinTarget(canvas, ID_PHOTO_TARGET_BYTES, ID_PHOTO_HARD_MAX_BYTES);
    if (encoded && (encoded.blob.size <= ID_PHOTO_TARGET_BYTES || maxWidth === candidateWidths[candidateWidths.length - 1])) {
      const cleanBase = file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "id-photo";
      const outFile = new File([encoded.blob], `${cleanBase}.${encoded.ext}`, {
        type: encoded.blob.type,
      });
      return { ok: true, file: outFile, width: outW, height: outH, bytes: outFile.size };
    }
  }

  return {
    ok: false,
    message: "증명사진을 512KB 이하로 최적화하지 못했습니다. 다른 사진을 선택해 주세요.",
  };
}
