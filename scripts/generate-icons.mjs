import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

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

function createPng(size) {
  const rowSize = 1 + size * 4;
  const raw = Buffer.alloc(rowSize * size);

  const inMark = (x, y) => {
    const nx = x / size;
    const ny = y / size;
    if (ny < 0.22 || ny > 0.78) return false;
    if (nx >= 0.28 && nx <= 0.4) return true;
    if (nx >= 0.6 && nx <= 0.72) return true;
    const t = (ny - 0.22) / 0.56;
    const cx = 0.34 + t * 0.3;
    return Math.abs(nx - cx) <= 0.07;
  };

  for (let y = 0; y < size; y += 1) {
    const row = y * rowSize;
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const offset = row + 1 + x * 4;
      const accent = y > size * 0.8 && y < size * 0.88 && x > size * 0.28 && x < size * 0.72;
      if (inMark(x, y)) {
        raw[offset] = 255;
        raw[offset + 1] = 255;
        raw[offset + 2] = 255;
        raw[offset + 3] = 255;
      } else if (accent) {
        raw[offset] = 227;
        raw[offset + 1] = 106;
        raw[offset + 2] = 18;
        raw[offset + 3] = 255;
      } else {
        raw[offset] = 12;
        raw[offset + 1] = 59;
        raw[offset + 2] = 94;
        raw[offset + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const dir = path.join(process.cwd(), "public", "icons");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "apple-touch-icon.png"), createPng(180));
fs.writeFileSync(path.join(dir, "icon-192.png"), createPng(192));
fs.writeFileSync(path.join(dir, "icon-512.png"), createPng(512));
