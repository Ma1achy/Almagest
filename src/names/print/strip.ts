// The printed dot code: seven rows of dots between two square targets, like the code on the edge of a film.
// It holds the first layer of the record of a place (names/place/index.ts) with a CRC-32C and 24 check bytes, so 12 of its 89 (113) bytes may be wrong.
//
//   7 modules target, 1 empty, 102 or 130 columns of data, 1 empty, 7 modules target; one module empty all round
//   bits run down each column, first column first; the last 2 (6) places alternate and carry nothing
import type { Matrix } from './qr';
import { GF256, checks, mend } from './rs';
import { sample, sizes, targets, type Grey, type Target } from './see';

const ROWS = 7, PARITY = 24;
const CRC = Uint32Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1; return c; });
/** CRC-32C (Castagnoli). Finds every burst of up to 32 bits. */
export function crc32c(b: Uint8Array, end = b.length): number { let c = 0xffffffff; for (let i = 0; i < end; i++) c = CRC[(c ^ b[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** Data bytes and data columns of the two sizes: a first layer of 60 or 84 bytes, its length and check. */
export const SIZES = [{ data: 65, columns: 102 }, { data: 89, columns: 130 }] as const;
/** Evens out the texture, so that empty bytes are not empty paper. */
const veil = (() => { let a = 0x2f6e2b1; return Uint8Array.from({ length: 113 }, () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return a & 255; }); })();

export function strip(data: Uint8Array): Matrix & { width: number; height: number } {
  const size = SIZES.find(s => data.length + 5 <= s.data);
  if (!size) throw new RangeError('The address is too long for the strip');
  const body = new Uint8Array(size.data);
  body.set([data.length, ...data]);
  const c = crc32c(body, size.data - 4);
  body.set([c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255], size.data - 4);
  const word = [...body, ...checks(GF256, body, PARITY)].map((v, i) => v ^ veil[i]!), width = size.columns + 16, dark = new Uint8Array(width * ROWS);
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (Math.max(Math.abs(x - 3), Math.abs(y - 3)) !== 2) dark[y * width + x] = dark[y * width + width - 7 + x] = 1;
  for (let i = 0; i < size.columns * ROWS; i++) dark[(i % ROWS) * width + 8 + Math.floor(i / ROWS)] = i < word.length * 8 ? (word[i >> 3]! >> (7 - (i & 7))) & 1 : i & 1;
  return { size: width, width, height: ROWS, dark };
}
function between(g: Grey, a: Target, b: Target, columns: number, on: 0 | 1): Uint8Array | null {
  const n = columns + 9, ux = (b.x - a.x) / n, uy = (b.y - a.y) / n, m = Math.hypot(ux, uy);
  const at = (x: number, y: number) => sample(g, a.x + ux * (x - 3) - uy * (y - 3), a.y + uy * (x - 3) + ux * (y - 3), m) * (on ? 1 : -1);
  // The targets themselves say what bright and dark are at either end.
  const level = (x0: number) => { let ink = 0, ni = 0, gap = 0, ng = 0; for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { const d = Math.max(Math.abs(x - 3), Math.abs(y - 3)), v = at(x0 + x, y); if (d === 2) { gap += v; ng++; } else { ink += v; ni++; } } return [ink / ni, gap / ng] as const; };
  const l = level(0), r = level(columns + 9);
  if (l[0] - l[1] < 12 || r[0] - r[1] < 12) return null;
  const size = SIZES.find(s => s.columns === columns)!, word = new Uint8Array(size.data + PARITY);
  for (let i = 0; i < word.length * 8; i++) { const x = Math.floor(i / ROWS), t = x / columns, cut = (l[0] + l[1]) / 2 * (1 - t) + (r[0] + r[1]) / 2 * t; if (at(8 + x, i % ROWS) > cut) word[i >> 3]! |= 128 >> (i & 7); }
  word.forEach((v, i) => { word[i] = v ^ veil[i]!; });
  if (mend(GF256, word, PARITY) < 0) return null;
  const body = word.subarray(0, size.data), c = ((body[size.data - 4]! << 24) | (body[size.data - 3]! << 16) | (body[size.data - 2]! << 8) | body[size.data - 1]!) >>> 0;
  const n8 = body[0]!;
  if (n8 > size.data - 5 || crc32c(body, size.data - 4) !== c) return null;
  return body.slice(1, 1 + n8);
}
/** The bytes on a strip somewhere in the picture, any way up, or null. */
export function readStrip(all: Grey): Uint8Array | null {
  for (const block of [12, 24, 6]) for (const g of sizes(all)) for (const on of [1, 0] as const) {
    const t = targets(g, on, block);
    for (const a of t) for (const b of t) {
      if (a === b || a.m > 1.5 * b.m || b.m > 1.5 * a.m) continue;
      const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y), far = Math.hypot(dx, dy);
      const n = far / ((a.m + b.m) / 2 * Math.max(dx, dy) / far);            // a line across a turned target is longer
      for (const { columns } of SIZES) if (Math.abs(n / (columns + 9) - 1) < 0.13) { const got = between(g, a, b, columns, on); if (got) return got; }
    }
  }
  return null;
}
