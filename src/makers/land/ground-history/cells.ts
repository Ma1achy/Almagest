import { COST, bit, hash, mix, smooth } from '../patterns/lib.ts';
export const SPLIT_SAMPLE = { e: 0, id: 0, l: 1, eo: 0, tx: 0, ty: 0, n: 0 };
export const EDGE_BY_LEVEL = new Float64Array(16), ID_BY_LEVEL = new Int32Array(16), SIZE_BY_LEVEL = new Float64Array(16);
export function splits(x: number, y: number, levels: number, s: number): void {
  COST.cell++; const j0 = Math.floor(y), jb = (j: number) => j + 0.55 * (bit(hash(j, 5, s), 0) - 0.5); let j = j0, lo = jb(j), hi = jb(j + 1); if (y < lo) { j--; hi = lo; lo = jb(j); } else if (y >= hi) { j++; lo = hi; hi = jb(j + 1); }
  const X = x + 0.618 * j + bit(hash(j, 7, s), 0), i0 = Math.floor(X), ib = (i: number) => i + 0.55 * (bit(hash(i, j, s + 1), 0) - 0.5); let i = i0, a = ib(i), b = ib(i + 1); if (X < a) { i--; b = a; a = ib(i); } else if (X >= b) { i++; a = b; b = ib(i + 1); }
  let u = X - a, v = y - lo, w = b - a, h = hi - lo, id = hash(i, j, s + 2), e = Math.min(u, w - u, v, h - v); EDGE_BY_LEVEL[0] = e; ID_BY_LEVEL[0] = id; SIZE_BY_LEVEL[0] = Math.min(w, h); SPLIT_SAMPLE.n = levels;
  for (let k = 1; k <= levels; k++) { const f = 0.34 + 0.32 * bit(id, 0), sk = 0.35 * (bit(id, 10) - 0.5); let d: number; if (w >= h) { const c = f * w + sk * (v - 0.5 * h); d = u - c; if (d < 0) { w *= f; id = hash(id, 1, s); } else { u -= f * w; w *= 1 - f; id = hash(id, 2, s); } } else { const c = f * h + sk * (u - 0.5 * w); d = v - c; if (d < 0) { h *= f; id = hash(id, 3, s); } else { v -= f * h; h *= 1 - f; id = hash(id, 4, s); } } EDGE_BY_LEVEL[k] = Math.abs(d); ID_BY_LEVEL[k] = id; SIZE_BY_LEVEL[k] = Math.min(w, h); e = Math.min(e, Math.abs(d)); }
  SPLIT_SAMPLE.e = e; SPLIT_SAMPLE.id = id; SPLIT_SAMPLE.l = Math.min(w, h); SPLIT_SAMPLE.tx = u / w - 0.5; SPLIT_SAMPLE.ty = v / h - 0.5;
}
/** One size of stones. h: height over the ground it lies on, m (0: none). foot: height of the nearest stone's side carried on below the ground, in stone widths: 0 at its outline, falling away from it. */
export const CLAST_SAMPLE = { h: 0, id: 0, D: 0, foot: -9, top: 0, nx: 0, ny: 0 };
const N7 = 6, CA = Float64Array.from({ length: N7 }, (_, e) => Math.cos(e * 6.2832 / N7)), SA = Float64Array.from({ length: N7 }, (_, e) => Math.sin(e * 6.2832 / N7));
/** D width m, share of ground under stones, rnd 0 broken .. 1 worn round, cut 0..1 planed on the side the wind (wx, wy) comes from, sunk share of the height below ground. */
export function clast(x: number, y: number, D: number, share: number, rnd: number, cut: number, sunk: number, wx: number, wy: number, s: number): void {
  COST.stone++; CLAST_SAMPLE.h = 0; CLAST_SAMPLE.foot = -9; const g = D * 1.15, X = x / g, Y = y / g, i0 = Math.floor(X), j0 = Math.floor(Y), p = Math.min(1, share * 3.6);
  for (let q = -1; q < 2; q++) for (let k = -1; k < 2; k++) {
    const h = hash(i0 + k, j0 + q, s); if (bit(h, 20) > p) continue; const m = hash(h, 5, s), R = 0.5 * D * (0.5 + 0.5 * bit(m, 0)), px = (X - i0 - k - 0.5 - 0.8 * (bit(h, 0) - 0.5)) * g / R, py = (Y - j0 - q - 0.5 - 0.8 * (bit(h, 10) - 0.5)) * g / R, r2 = px * px + py * py; if (r2 > 5) continue;
    const t = bit(m, 10) * 6.2832, c = Math.cos(t), n = Math.sin(t), asp = 1.05 + 0.6 * bit(m, 20), u = px * c + py * n, v = (py * c - px * n) * asp, h3 = hash(m, 9, s), h4 = hash(m, 11, s), tall = mix(0.62, 0.52, rnd) * (0.65 + 0.7 * bit(h3, 20)) / Math.sqrt(asp);
    let z = tall * (1 + 0.42 * (bit(h3, 0) - 0.5) * u * 2 + 0.42 * (bit(h3, 10) - 0.5) * v * 2); for (let e = 0; e < N7; e++) { const w = ((h4 >>> (e * 4)) & 15) / 15, a = CA[e]!, b = SA[e]!, w2 = ((h3 >>> (e * 3 + 2)) & 7) / 7, d = 0.70 + 0.28 * w, st = 0.55 + 2.6 * w2 * w2, f = (d - (u * a + v * b) - 0.12 * w * (u * b - v * a)) * st + 0.12 * tall; if (f < z) z = f; }
    if (cut > 0) { const wu = -(wx * c + wy * n), wv = -(wy * c - wx * n), f = (0.55 - (u * wu + v * wv)) * 0.62 + 0.10; z = Math.min(z, mix(9, f, cut > 0.35 ? 1 : 0) + (1 - cut)); }
    if (rnd > 0) { const r = Math.sqrt(u * u + v * v) / 0.93, ball = r < 1 ? tall * 1.12 * Math.sqrt(1 - r * r) : tall * 3 * (1 - r); z = mix(z, ball, rnd < 0.5 ? rnd : smooth(-0.1, 0.9, rnd)); if (rnd < 0.5) { const d = z - ball; void d; } }
    const t0 = z - sunk * tall, top = t0 * R; if (top > CLAST_SAMPLE.h) { CLAST_SAMPLE.h = top; CLAST_SAMPLE.id = m | 1; CLAST_SAMPLE.top = z / tall; } if (t0 < 0 && 0.2 * t0 > CLAST_SAMPLE.foot) CLAST_SAMPLE.foot = 0.2 * t0;
  } CLAST_SAMPLE.D = D;
}
