import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const NAVY = [9, 32, 68];
const GOLD = [200, 149, 22];
const WHITE = [255, 255, 255];
const SUPERSAMPLE = 4;

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(size, pixels) {
  const rowSize = 1 + size * 4;
  const raw = Buffer.alloc(rowSize * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * rowSize] = 0;
    pixels.copy(raw, y * rowSize + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function inPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// 0~1 정규화 좌표의 'N' 글자와 하단 강조 막대 (기존 앱 아이콘과 같은 형태)
const N_SHAPES = [
  [[0.27, 0.2], [0.39, 0.2], [0.39, 0.72], [0.27, 0.72]],
  [[0.61, 0.2], [0.73, 0.2], [0.73, 0.72], [0.61, 0.72]],
  [[0.27, 0.2], [0.41, 0.2], [0.73, 0.72], [0.59, 0.72]],
];
const BAR = [[0.27, 0.78], [0.73, 0.78], [0.73, 0.85], [0.27, 0.85]];

function render(size, shade) {
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < SUPERSAMPLE; sy += 1) {
        for (let sx = 0; sx < SUPERSAMPLE; sx += 1) {
          const nx = (x + (sx + 0.5) / SUPERSAMPLE) / size;
          const ny = (y + (sy + 0.5) / SUPERSAMPLE) / size;
          const color = shade(nx, ny);
          if (!color) continue;
          const [r, g, b, a = 255] = color;
          acc[0] += r * a;
          acc[1] += g * a;
          acc[2] += b * a;
          acc[3] += a;
        }
      }
      const offset = (y * size + x) * 4;
      const samples = SUPERSAMPLE * SUPERSAMPLE;
      if (acc[3] > 0) {
        pixels[offset] = Math.round(acc[0] / acc[3]);
        pixels[offset + 1] = Math.round(acc[1] / acc[3]);
        pixels[offset + 2] = Math.round(acc[2] / acc[3]);
      }
      pixels[offset + 3] = Math.round(acc[3] / samples);
    }
  }
  return encodePng(size, pixels);
}

const inN = (x, y) => N_SHAPES.some((shape) => inPolygon(x, y, shape));
const inBar = (x, y) => inPolygon(x, y, BAR);

// 알림 창 큰 아이콘: 네이비 라운드 배경 + 흰 N + 골드 막대
const notificationIcon = (x, y) => {
  if (!inRoundedRect(x, y, 0, 0, 1, 1, 0.22)) return null;
  if (inN(x, y)) return WHITE;
  if (inBar(x, y)) return GOLD;
  return NAVY;
};

// 상태 표시줄 배지: Android는 알파 채널만 사용하므로 투명 배경 위 흰색 실루엣
const badge = (x, y) => (inN(x, y) || inBar(x, y) ? WHITE : null);

const dir = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "notification-icon-192.png"), render(192, notificationIcon));
fs.writeFileSync(path.join(dir, "notification-badge-96.png"), render(96, badge));
console.log("generated notification-icon-192.png, notification-badge-96.png");
