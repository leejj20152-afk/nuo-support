import type { IdPhotoKind } from "@/lib/types";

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

export const DIRECT_TRADE_MAX_WIDTH = 1200;
export const DIRECT_TRADE_MAX_HEIGHT = 1600;
export const DIRECT_TRADE_TARGET_BYTES = 320 * 1024;
export const DIRECT_TRADE_HARD_MAX_BYTES = 800 * 1024;

export const ID_PHOTO_WIDTH = 600;
export const ID_PHOTO_HEIGHT = 800;
export const LOGO_MAX_SIDE = 600;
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

type BrowserFaceDetector = {
  detect: (source: HTMLCanvasElement | HTMLImageElement) => Promise<Array<{ boundingBox?: DOMRectReadOnly }>>;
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

/**
 * 프리랜서 증명사진 전용 검증기:
 * 로고(투명배경·정방형·단색 그래픽), 가로 배너, 문서/화면 캡처, 인물 없는 일반 사진을 차단하고
 * 세로형(3:4 등) 정면 인물 증명사진만 통과시킵니다.
 */
async function verifyPortraitIdPhotoElement(
  img: HTMLImageElement,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  if (srcW < 180 || srcH < 220) {
    return {
      ok: false,
      message: "증명사진 해상도가 너무 작습니다. 선명한 정면 인물 증명사진(최소 180×220px 이상)을 선택해 주세요.",
    };
  }

  const ratio = srcW / srcH;
  if (ratio > 0.96) {
    return {
      ok: false,
      message: "가로형 사진·정방형 로고·배너 이미지는 등록할 수 없습니다. 세로형(3:4 반명함/여권 규격) 본인 증명사진만 업로드해 주세요.",
    };
  }
  if (ratio < 0.52) {
    return {
      ok: false,
      message: "휴대폰 전체 화면 캡처나 세로로 지나치게 긴 이미지는 사용할 수 없습니다. 3:4 규격의 본인 증명사진을 선택해 주세요.",
    };
  }

  const sampleW = 180;
  const sampleH = 240;
  const probe = document.createElement("canvas");
  probe.width = sampleW;
  probe.height = sampleH;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return { ok: false, message: "브라우저 이미지 검증기를 실행하지 못했습니다." };
  }

  ctx.clearRect(0, 0, sampleW, sampleH);
  ctx.drawImage(img, 0, 0, srcW, srcH, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
  const totalPixels = sampleW * sampleH;

  let transparentPixels = 0;
  const colorBuckets = new Map<number, number>();

  let faceZoneTotal = 0;
  let faceZoneSkin = 0;

  const topCornerLumasL: number[] = [];
  const topCornerLumasR: number[] = [];

  for (let y = 0; y < sampleH; y += 1) {
    for (let x = 0; x < sampleW; x += 1) {
      const idx = (y * sampleW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a < 245) {
        transparentPixels += 1;
      }

      // 4-bit RGB 양자화(4,096 버킷)로 단색 벡터 로고·문서 캡처 판별
      const bucket = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      colorBuckets.set(bucket, (colorBuckets.get(bucket) ?? 0) + 1);

      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      // 상단 좌·우 배경 코너 샘플링 (단색 스튜디오 배경 여부 확인)
      if (y < Math.round(sampleH * 0.16)) {
        if (x < Math.round(sampleW * 0.16)) topCornerLumasL.push(luma);
        else if (x >= Math.round(sampleW * 0.84)) topCornerLumasR.push(luma);
      }

      // 중앙 상단 얼굴 영역(x: 24%..76%, y: 12%..62%) 자연 피부톤 분포 확인
      if (
        x >= Math.round(sampleW * 0.24) &&
        x <= Math.round(sampleW * 0.76) &&
        y >= Math.round(sampleH * 0.12) &&
        y <= Math.round(sampleH * 0.62)
      ) {
        faceZoneTotal += 1;
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const isSkinTone =
          luma >= 45 &&
          luma <= 245 &&
          r > g &&
          r > b &&
          cb >= 75 &&
          cb <= 138 &&
          cr >= 130 &&
          cr <= 182 &&
          cr > cb + 8;
        if (isSkinTone) {
          faceZoneSkin += 1;
        }
      }
    }
  }

  // 1) 투명 픽셀이 포함된 PNG/WebP 로고·아이콘 즉시 차단
  if (transparentPixels / totalPixels > 0.01) {
    return {
      ok: false,
      message: "투명 배경이 포함된 로고·아이콘 이미지는 등록할 수 없습니다. 실제 촬영된 본인 증명사진을 선택해 주세요.",
    };
  }

  // 2) 단색 위주 로고·일러스트·문서 캡처 차단
  const sortedCounts = Array.from(colorBuckets.values()).sort((a, b) => b - a);
  const top2Ratio = ((sortedCounts[0] ?? 0) + (sortedCounts[1] ?? 0)) / totalPixels;
  if (colorBuckets.size < 28 || top2Ratio > 0.88) {
    return {
      ok: false,
      message: "로고, 문자 이미지, 문서 캡처 등 그래픽 파일은 등록할 수 없습니다. 실제 촬영된 본인 증명사진을 업로드해 주세요.",
    };
  }

  // 3) 브라우저 FaceDetector API 지원 환경(Chrome/Edge/Android WebView 등)에서 정면 단일 얼굴 검증
  const globalWithFace = globalThis as unknown as {
    FaceDetector?: new (opts?: { maxDetectedFaces?: number; fastMode?: boolean }) => BrowserFaceDetector;
  };
  if (typeof globalWithFace.FaceDetector === "function") {
    try {
      const detector = new globalWithFace.FaceDetector({ maxDetectedFaces: 5, fastMode: true });
      const faces = await detector.detect(probe);
      if (faces.length === 0) {
        return {
          ok: false,
          message: "인물 얼굴이 확인되지 않는 이미지입니다. 프리랜서는 로고·사물·풍경 사진이 아닌 본인 정면 증명사진만 등록할 수 있습니다.",
        };
      }
      if (faces.length > 1) {
        return {
          ok: false,
          message: "여러 명이 함께 찍힌 사진은 사용할 수 없습니다. 본인 단독 증명사진을 선택해 주세요.",
        };
      }
    } catch {
      // FaceDetector 미구현 플랫폼(일부 OS)에서는 아래 픽셀 기반 인물·배경 검증으로 이어서 판별
    }
  }

  // 4) 모든 브라우저 공통: 중앙 상단 얼굴 피부톤 비율 검증
  const skinRatio = faceZoneTotal > 0 ? faceZoneSkin / faceZoneTotal : 0;
  if (skinRatio < 0.06) {
    return {
      ok: false,
      message: "정면 인물이 확인되지 않습니다. 프리랜서는 로고·배너·장비 사진이 아닌 본인 증명사진만 업로드할 수 있습니다.",
    };
  }

  // 5) 상단 좌·우 배경 복잡도 검증 (야외 풍경·실내 잡다한 일반 스냅 사진 차단)
  const stdDev = (values: number[]) => {
    if (values.length === 0) return 0;
    const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
    const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
    return Math.sqrt(variance);
  };
  if (stdDev(topCornerLumasL) > 58 && stdDev(topCornerLumasR) > 58) {
    return {
      ok: false,
      message: "배경이 복잡한 일반 사진은 증명사진으로 사용할 수 없습니다. 단색 배경의 정면 증명사진을 업로드해 주세요.",
    };
  }

  return { ok: true };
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
 * 직거래 장터 물품 사진 최적화:
 * - 최대 1200×1600px 비율 유지 자동 리사이즈
 * - WebP 우선 자동 압축(목표 320KB 이하, 최대 800KB 이하)
 */
export async function optimizeDirectTradeImage(file: File): Promise<OptimizedImageResult> {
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

  const candidateMaxWidths = [DIRECT_TRADE_MAX_WIDTH, 1024, 860, 720];
  for (const capW of candidateMaxWidths) {
    let scale = 1;
    if (srcW > capW) scale = Math.min(scale, capW / srcW);
    if (srcH * scale > DIRECT_TRADE_MAX_HEIGHT) {
      scale = Math.min(scale, DIRECT_TRADE_MAX_HEIGHT / srcH);
    }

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

    const encoded = await encodeWithinTarget(
      canvas,
      DIRECT_TRADE_TARGET_BYTES,
      DIRECT_TRADE_HARD_MAX_BYTES,
    );
    if (
      encoded &&
      (encoded.blob.size <= DIRECT_TRADE_TARGET_BYTES ||
        capW === candidateMaxWidths[candidateMaxWidths.length - 1])
    ) {
      const cleanBase = file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "direct-trade";
      const outFile = new File([encoded.blob], `${cleanBase}.${encoded.ext}`, {
        type: encoded.blob.type,
      });
      return { ok: true, file: outFile, width: outW, height: outH, bytes: outFile.size };
    }
  }

  return {
    ok: false,
    message: "물품 사진을 800KB 이하로 압축하지 못했습니다. 다른 사진을 선택해 주세요.",
  };
}

/**
 * 업체 관계자 전용: 업체 로고 대체 이미지 최적화 (원본 비율 보존 + 화이트 배경 패딩, 최대 600px, 512KB 이하)
 */
async function optimizeCompanyLogoElement(
  file: File,
  img: HTMLImageElement,
): Promise<OptimizedImageResult> {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW < 60 || srcH < 60) {
    return { ok: false, message: "로고 이미지 해상도가 너무 작습니다. (최소 60×60px 이상)" };
  }

  const ratio = srcW / srcH;
  if (ratio < 0.2 || ratio > 6) {
    return {
      ok: false,
      message: "가로·세로 비율이 지나치게 극단적인 이미지입니다. 식별 가능한 업체 로고 이미지를 선택해 주세요.",
    };
  }

  const candidateSides = [LOGO_MAX_SIDE, 480, 360];
  for (const maxSide of candidateSides) {
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const drawW = Math.max(60, Math.round(srcW * scale));
    const drawH = Math.max(60, Math.round(srcH * scale));

    const canvasW = Math.max(drawW, Math.min(maxSide, Math.round(Math.max(drawW, drawH) * 0.9)));
    const canvasH = Math.max(drawH, Math.min(maxSide, Math.round(Math.max(drawW, drawH) * 0.9)));
    const padX = Math.round((canvasW - drawW) / 2);
    const padY = Math.round((canvasH - drawH) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, message: "브라우저 이미지 처리기를 열지 못했습니다." };

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, srcW, srcH, padX, padY, drawW, drawH);

    const encoded = await encodeWithinTarget(canvas, ID_PHOTO_TARGET_BYTES, ID_PHOTO_HARD_MAX_BYTES);
    if (encoded && (encoded.blob.size <= ID_PHOTO_TARGET_BYTES || maxSide === candidateSides[candidateSides.length - 1])) {
      const cleanBase = file.name.replace(/\.[^.]+$/, "").slice(0, 32) || "company-logo";
      const outFile = new File([encoded.blob], `${cleanBase}.${encoded.ext}`, {
        type: encoded.blob.type,
      });
      return { ok: true, file: outFile, width: canvasW, height: canvasH, bytes: outFile.size };
    }
  }

  return {
    ok: false,
    message: "업체 로고 이미지를 512KB 이하로 최적화하지 못했습니다. 다른 파일을 선택해 주세요.",
  };
}

/**
 * 가입확인서 증명사진 / 업체 로고 최적화
 * - strictPortrait: true(프리랜서 또는 증명사진 전용 모드)일 경우 로고·배너·일반 사진을 차단합니다.
 * - mode: 'company_logo'(업체 관계자 로고 대체 선택 시)일 경우 로고 비율을 보존해 최적화합니다.
 */
export async function optimizeIdPhoto(
  file: File,
  options?: { strictPortrait?: boolean; mode?: IdPhotoKind },
): Promise<OptimizedImageResult> {
  const mode: IdPhotoKind = options?.mode ?? "id_photo";
  const strictPortrait = Boolean(options?.strictPortrait);

  if (!isAllowedAdImageMime(file.type)) {
    return {
      ok: false,
      message:
        mode === "company_logo"
          ? "JPG, PNG, WEBP 형식의 업체 로고 이미지만 첨부할 수 있습니다."
          : "JPG, PNG, WEBP 형식의 증명사진만 첨부할 수 있습니다.",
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

  if (mode === "company_logo" && !strictPortrait) {
    return optimizeCompanyLogoElement(file, img);
  }

  if (strictPortrait) {
    const check = await verifyPortraitIdPhotoElement(img);
    if (!check.ok) return check;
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
