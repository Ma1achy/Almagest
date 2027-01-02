import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

// source: PNG specification, 8-byte signature and annex D chunk CRC-32
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, data) {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  const check = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  check.writeUInt32BE(crc32(named), 0);
  return Buffer.concat([length, named, check]);
}

export function pngBytes(width, height, pixels, options = {}) {
  const channels = options.channels ?? 3;
  const colorType = channels === 4 ? 6 : 2;
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  const bytes = Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  for (let y = 0; y < height; y++) {
    bytes.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = colorType;
  const deflated = options.level !== undefined ? deflateSync(raw, { level: options.level }) : deflateSync(raw);
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', deflated), chunk('IEND', Buffer.alloc(0))]);
}

export function writePng(path, width, height, pixels, options = {}) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, pngBytes(width, height, pixels, options));
}

export function decodePngBuffer(buffer, label = 'PNG') {
  let offset = 8;
  let w = 0;
  let h = 0;
  let ch = 0;
  const parts = [];
  while (offset < buffer.length) {
    const len = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 })[data[9]] ?? 0;
      if (data[8] !== 8 || !ch || data[12]) throw new Error(`PNG kind not read: ${label}`);
    }
    if (type === 'IDAT') parts.push(data);
    offset += 12 + len;
  }
  const inflated = inflateSync(Buffer.concat(parts));
  const stride = w * ch;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = inflated[y * (stride + 1)];
    const row = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= ch ? out[y * stride + x - ch] : 0;
      const up = y ? out[(y - 1) * stride + x] : 0;
      const corner = x >= ch && y ? out[(y - 1) * stride + x - ch] : 0;
      let predict = 0;
      if (filter === 1) predict = left;
      else if (filter === 2) predict = up;
      else if (filter === 3) predict = (left + up) >> 1;
      else if (filter === 4) {
        const base = left + up - corner;
        const dl = Math.abs(base - left);
        const du = Math.abs(base - up);
        const dc = Math.abs(base - corner);
        predict = dl <= du && dl <= dc ? left : du <= dc ? up : corner;
      }
      out[y * stride + x] = inflated[row + x] + predict;
    }
  }
  return { w, h, ch, data: out };
}

export function readPng(path) {
  return decodePngBuffer(readFileSync(path), path);
}

// source: OURS, a step of 8 in 255 is seen, and one pixel in a thousand is a thin line across the picture
const SEEN_STEP = 8;
export const SEEN_SHARE = .001;

export function changedShare(a, b) {
  if (a.w !== b.w || a.h !== b.h) return 1;
  let changed = 0;
  for (let at = 0; at < a.data.length; at += a.ch) {
    for (let k = 0; k < Math.min(3, a.ch); k++) if (Math.abs(a.data[at + k] - b.data[at + k]) > SEEN_STEP) { changed++; break; }
  }
  return changed / (a.w * a.h);
}
