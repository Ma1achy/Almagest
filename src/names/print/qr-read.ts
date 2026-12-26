// Reads a QR code out of a picture: flat, any size, any turn. A phone's camera app reads the bent ones.
import { ALNUM, MASKS, formatPlaces, formatWord, frame, layout, zigzag, type Level } from './qr';
import { GF256, mend } from './rs';
import { sample, sizes, targets, type Grey, type Target } from './see';

function decode(words: number[], v: number): string | null {
  let at = 0;
  const get = (n: number) => { let x = 0; for (let i = 0; i < n; i++, at++) x = x << 1 | ((words[at >> 3] ?? 0) >> (7 - (at & 7)) & 1); return x; }, end = words.length * 8, k = v < 10 ? 0 : v < 27 ? 1 : 2;
  const bytes: number[] = [], say = (s: string) => { for (const c of s) bytes.push(c.charCodeAt(0)); };
  while (end - at >= 4) {
    const mode = get(4);
    if (mode === 0) break;
    if (mode === 1) for (let n = get([10, 12, 14][k]!); n > 0; n -= 3) { const d = Math.min(3, n), x = get([0, 4, 7, 10][d]!); if (x >= 10 ** d || at > end) return null; say(String(x).padStart(d, '0')); }
    else if (mode === 2) for (let n = get([9, 11, 13][k]!); n > 0; n -= 2) { if (n > 1) { const x = get(11); if (x >= 2025 || at > end) return null; say(ALNUM[Math.floor(x / 45)]! + ALNUM[x % 45]!); } else { const x = get(6); if (x >= 45 || at > end) return null; say(ALNUM[x]!); } }
    else if (mode === 4) for (let n = get([8, 16, 16][k]!); n > 0; n--) { if (at + 8 > end) return null; bytes.push(get(8)); }
    else return null;
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes)); } catch { return null; }
}
function grid(g: Grey, c: Target, x: Target, y: Target, v: number, dark: 0 | 1): string | null {
  const size = 17 + 4 * v, n = size - 7, ux = (x.x - c.x) / n, uy = (x.y - c.y) / n, vx = (y.x - c.x) / n, vy = (y.y - c.y) / n, m = Math.hypot(ux, uy);
  const val = new Float32Array(size * size);
  let lo = 255, hi = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const s = sample(g, c.x + ux * (i - 3) + vx * (j - 3), c.y + uy * (i - 3) + vy * (j - 3), m); val[j * size + i] = s; lo = Math.min(lo, s); hi = Math.max(hi, s); }
  if (hi - lo < 30) return null;
  const bit = Uint8Array.from(val, s => (s > (lo + hi) / 2 ? 1 : 0) ^ (dark ? 0 : 1));
  let best: [number, Level, number] = [4, 'L', 0];
  for (const copy of formatPlaces(size)) { const f = copy.reduce((a, [i, j], b) => a | bit[j * size + i]! << b, 0); for (const l of ['L', 'M', 'Q', 'H'] as const) for (let k = 0; k < 8; k++) { let d = f ^ formatWord(l, k), q = 0; for (; d; d &= d - 1) q++; if (q < best[0]) best = [q, l, k]; } }
  if (best[0] > 3) return null;
  const { fixed } = frame(v), { total, blocks, per } = layout(v, best[1]), raw = new Uint8Array(total);
  let i = 0;
  for (const at of zigzag(size, fixed)) { if (i >= total * 8) break; raw[i >> 3]! |= (bit[at]! ^ (MASKS[best[2]]!(at % size, Math.floor(at / size)) ? 1 : 0)) << (7 - (i & 7)); i++; }
  const short = blocks - total % blocks, small = Math.floor(total / blocks) - per, parts = Array.from({ length: blocks }, (_, k) => new Uint8Array(small + (k < short ? 0 : 1) + per));
  let p = 0;
  for (let k = 0; k <= small; k++) for (let b = 0; b < blocks; b++) if (k < small || b >= short) parts[b]![k] = raw[p++]!;
  for (let k = 0; k < per; k++) for (const q of parts) q[q.length - per + k] = raw[p++]!;
  const words: number[] = [];
  for (const q of parts) { if (mend(GF256, q, per) < 0) return null; words.push(...q.subarray(0, q.length - per)); }
  return decode(words, v);
}
/** Text of the first code that can be read, or null. */
export function readQr(all: Grey): string | null {
  let tries = 0;
  for (const block of [12, 24, 6]) for (const g of sizes(all)) for (const on of [0, 1] as const) {
    const t = targets(g, on, block).slice(0, 14);
    for (const c of t) for (const x of t) for (const y of t) {
      if (x === c || y === c || x === y) continue;
      const ax = x.x - c.x, ay = x.y - c.y, bx = y.x - c.x, by = y.y - c.y, a = Math.hypot(ax, ay), b = Math.hypot(bx, by), m = (c.m + x.m + y.m) / 3;
      if (Math.abs(a - b) > 0.12 * a || Math.abs(ax * bx + ay * by) > 0.12 * a * b || ax * by - ay * bx < 0 || Math.max(c.m, x.m, y.m) > 1.6 * Math.min(c.m, x.m, y.m)) continue;
      const guess = Math.round(((a + b) / 2 / (m * Math.max(Math.abs(ax), Math.abs(ay)) / a) + 7 - 17) / 4);
      for (const v of [guess, guess - 1, guess + 1, guess - 2, guess + 2]) if (v > 0 && v <= 40 && ++tries < 400) { const s = grid(g, c, x, y, v, on); if (s !== null) return s; }
    }
  }
  return null;
}
