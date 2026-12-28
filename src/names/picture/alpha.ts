import { chance, crc } from './bits';
import type { Pattern } from './read/mark';
import { ROOM } from './tile';

const BLOCK_SIDE_PX = 64, CELLS = 32, BLOCK = CELLS * CELLS / 8, BODY = BLOCK - 10;
// source: the block count in byte 5 of the header.
export const fitsAlpha = (w: number, h: number, bytes: number) =>
  bytes <= BODY * Math.min(255, Math.floor(w / BLOCK_SIDE_PX) * Math.floor(h / BLOCK_SIDE_PX));
const HEAD = [0xd3, 0x5a, 0x96, 0x2b], START = 0x416c7068n;
const mixer = (() => { const c = chance(0xa1fa); return Uint8Array.from({ length: BLOCK }, (_, i) => i < 4 ? 0 : c() >>> 24); })();

export function markAlpha(px: Uint8ClampedArray, w: number, h: number, t: Pattern, whole: Uint8Array | null): boolean {
  for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) return false;
  const total = whole ? Math.ceil(whole.length / BODY) : 0;
  if (whole && !fitsAlpha(w, h, whole.length)) return false;
  const step = Math.min(Math.floor(w / BLOCK_SIDE_PX), Math.max(Math.ceil(total / Math.floor(h / BLOCK_SIDE_PX)), Math.ceil(Math.sqrt(total))));
  const blocks = Array.from({ length: total }, (_, n) => {
    const b = new Uint8Array(BLOCK); b.set(HEAD); b[4] = n; b[5] = total; b.set(whole!.subarray(n * BODY, n * BODY + BODY), 6);
    const c = crc(b.subarray(0, BLOCK - 4), 32, START); for (let i = 0; i < 4; i++) b[BLOCK - 4 + i] = Number(c >> BigInt(8 * (3 - i)) & 255n);
    return b.map((v, i) => v ^ mixer[i]!);
  });
  for (let y = 0; y < h; y++) {
    const o = t.at[y]! * t.side, by = y / BLOCK_SIDE_PX | 0, cy = (y % BLOCK_SIDE_PX) >> 1;
    for (let x = 0, i = y * w * 4 + 3; x < w; x++, i += 4) {
      let on = t.data[o + t.at[x]!]! > 0;
      if (total && x & y & 1) { const n = ((x / BLOCK_SIDE_PX | 0) + by * step) % total, c = cy * CELLS + ((x % BLOCK_SIDE_PX) >> 1); on = (blocks[n]![c >> 3]! >> (7 - (c & 7)) & 1) === 1; }
      if (!on) px[i] = 254;
    }
  }
  return true;
}
export function readAlpha(px: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array | null {
  let some = 0;
  for (let i = 3; i < px.length; i += 4) { const a = px[i]!; if (a < 254) continue; if (a === 254) some++; }
  if (some < w * h / 50) return null;
  for (let way = 0; way < 8; way++) {
    const W = way & 1 ? h : w, H = way & 1 ? w : h;
    const bit = (a: number, b: number) => {
      const p = way & 2 ? W - 1 - a : a, q = way & 4 ? H - 1 - b : b, x = way & 1 ? q : p, y = way & 1 ? p : q;
      return px[(y * w + x) * 4 + 3] === 255 ? 1 : 0;
    };
    const head = (a: number, b: number) => { for (let i = 0; i < 32; i++) if (bit(a + 1 + 2 * i, b + 1) !== (HEAD[i >> 3]! >> (7 - (i & 7)) & 1)) return false; return true; };
    for (let oy = 0; oy < BLOCK_SIDE_PX; oy++) for (let ox = 0; ox < BLOCK_SIDE_PX; ox++) {
      if (ox + BLOCK_SIDE_PX > W || oy + BLOCK_SIDE_PX > H || !head(ox, oy)) continue;
      const parts: (Uint8Array | undefined)[] = []; let total = 0, have = 0;
      for (let b = oy; b + BLOCK_SIDE_PX <= H; b += BLOCK_SIDE_PX) for (let a = ox; a + BLOCK_SIDE_PX <= W; a += BLOCK_SIDE_PX) {
        if (!head(a, b)) continue;
        const d = new Uint8Array(BLOCK);
        for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) if (bit(a + 1 + 2 * i, b + 1 + 2 * j)) { const c = j * CELLS + i; d[c >> 3]! |= 128 >> (c & 7); }
        for (let i = 0; i < BLOCK; i++) d[i]! ^= mixer[i]!;
        const c = crc(d.subarray(0, BLOCK - 4), 32, START);
        if ([0, 1, 2, 3].some(i => d[BLOCK - 4 + i] !== Number(c >> BigInt(8 * (3 - i)) & 255n))) continue;
        const n = d[4]!, t = d[5]!;
        if (!t || n >= t || total && t !== total) continue;
        total = t; if (!parts[n]) { parts[n] = d.slice(6, 6 + BODY); have++; }
        if (have === total) { const o = new Uint8Array(total * BODY); parts.forEach((p, i) => o.set(p!, i * BODY)); return trimmed(o); }
      }
    }
  }
  return null;
}
function trimmed(o: Uint8Array): Uint8Array | null {
  const n = 6 + (o[1]! & 127) + (o[1]! & 128 ? ROOM.edits[0] : 0) + ROOM.view[0] + new DataView(o.buffer).getUint32(2) + 4;
  return n <= o.length ? o.slice(0, n) : null;
}
