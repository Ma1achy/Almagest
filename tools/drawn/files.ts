import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import type { Sheet } from '../../src/engine/drawn/page';
import type { Texture } from '../../src/engine/drawn/marks/paper';

export const ROOT = process.cwd();
/** 8-bit PNG without interlace: values, channels. */
export function readPng(path: string) {
  const b = readFileSync(path); let p = 8, w = 0, h = 0, ch = 0; const parts: Buffer[] = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[d[9]!] ?? 0; if (d[8] !== 8 || !ch || d[12]) throw new Error('PNG kind not read: ' + path); }
    if (t === 'IDAT') parts.push(d); p += 12 + n; }
  const r = inflateSync(Buffer.concat(parts)), s = w * ch, a = new Uint8Array(s * h);
  for (let y = 0; y < h; y++) { const f = r[y * (s + 1)]!, o = y * (s + 1) + 1;
    for (let x = 0; x < s; x++) { const l = x >= ch ? a[y * s + x - ch]! : 0, u = y ? a[(y - 1) * s + x]! : 0, c = x >= ch && y ? a[(y - 1) * s + x - ch]! : 0; let q = 0;
      if (f === 1) q = l; else if (f === 2) q = u; else if (f === 3) q = (l + u) >> 1; else if (f === 4) { const e = l + u - c, i = Math.abs(e - l), j = Math.abs(e - u), k = Math.abs(e - c); q = i <= j && i <= k ? l : j <= k ? u : c; }
      a[y * s + x] = r[o + x]! + q; } }
  return { w, h, ch, data: a };
}
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function pngBytes(w: number, h: number, rgb: Uint8Array) {
  const raw = Buffer.alloc((3 * w + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + 3 * w * y, 3 * w).copy(raw, y * (3 * w + 1) + 1);
  const chunk = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); let c = 0xffffffff; for (let i = 4; i < 8 + d.length; i++) c = TABLE[(c ^ b[i]!) & 255]! ^ (c >>> 8); b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + d.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 4 })), chunk('IEND', Buffer.alloc(0))]);
}
export function writePng(path: string, w: number, h: number, rgb: Uint8Array) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, pngBytes(w,h,rgb));
}
/** One of the owner's sheets, cut into cells with their own smaller copies. */
export function sheet(name: string, folder = 'assets/drawings/bitmap'): Sheet & { meta: Record<string, any> } {
  const dir = folder.startsWith('/') ? folder : join(ROOT, folder), meta = JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8')), png = readPng(join(dir, name + '.png'));
  const cellW = meta.w ?? meta.cell, cellH = meta.h ?? meta.cell, cols = meta.cols ?? 1, n = meta.n as number, levels = [{ w: cellW, h: cellH, data: new Uint8Array(cellW * cellH * n) }];
  for (let i = 0; i < n; i++) for (let y = 0; y < cellH; y++) for (let x = 0; x < cellW; x++) levels[0]!.data[(i * cellH + y) * cellW + x] = png.data[png.ch * (((Math.floor(i / cols) * cellH + y) * png.w) + i % cols * cellW + x) + png.ch - 1]!;
  while (levels.at(-1)!.w > 2 && levels.at(-1)!.h > 2) { const p = levels.at(-1)!, w = p.w >> 1, h = p.h >> 1, data = new Uint8Array(w * h * n);
    for (let i = 0; i < n; i++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (i * p.h + 2 * y) * p.w + 2 * x; data[(i * h + y) * w + x] = (p.data[o]! + p.data[o + 1]! + p.data[o + p.w]! + p.data[o + p.w + 1]! + 2) >> 2; }
    levels.push({ w, h, data }); }
  return { cellW, cellH, count: n, levels, meta };
}
export function paper(path = process.env.PAPER!): Texture { const p = readPng(path); if (p.ch !== 3) throw new Error('paper must be RGB'); return { w: p.w, h: p.h, rgb: p.data }; }
