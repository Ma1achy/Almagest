/** A picture as brightness, blue-yellow and, where it has any, transparency; levels of 0 to 255. */
import { box, busyness, strengthC, strengthY } from './eye';

export interface Planes { w: number; h: number; y: Float32Array; c: Float32Array; a: Float32Array | null }

/** Weights of an averaging or straight-line resize along one line: for each new pixel its first source pixel and shares. */
function shares(from: number, to: number) {
  const f = from / to, reach = Math.max(1, f), n = Math.ceil(reach) + 2, first = new Int32Array(to), part = new Float32Array(to * n);
  for (let i = 0; i < to; i++) {
    const mid = (i + .5) * f;
    let s = 0; const a = Math.max(0, Math.floor(mid - (f > 1 ? f / 2 : 1)));
    first[i] = a;
    for (let k = 0; k < n && a + k < from; k++) {
      const v = f > 1 ? Math.max(0, Math.min(a + k + 1, mid + f / 2) - Math.max(a + k, mid - f / 2)) : Math.max(0, 1 - Math.abs(a + k + .5 - mid));
      part[i * n + k] = v; s += v;
    }
    for (let k = 0; k < n; k++) part[i * n + k]! /= s;
  }
  return { first, part, n };
}
export function resize(src: Float32Array, w: number, h: number, W: number, H: number): Float32Array {
  if (W === w && H === h) return src;
  const X = shares(w, W), Y = shares(h, H), mid = new Float32Array(W * h), out = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    let s = 0; const o = y * w + X.first[x]!, p = x * X.n;
    for (let k = 0; k < X.n; k++) { const v = X.part[p + k]!; if (v) s += v * src[o + k]!; }
    mid[y * W + x] = s;
  }
  for (let y = 0; y < H; y++) for (let k = 0; k < Y.n; k++) {
    const v = Y.part[y * Y.n + k]!; if (!v) continue;
    const o = (Y.first[y]! + k) * W, q = y * W;
    for (let x = 0; x < W; x++) out[q + x]! += v * mid[o + x]!;
  }
  return out;
}
export function resizePlanes(p: Planes, f: number): Planes {
  const w = Math.max(1, Math.round(p.w * f)), h = Math.max(1, Math.round(p.h * f)), go = (s: Float32Array) => resize(s, p.w, p.h, w, h);
  return { w, h, y: go(p.y), c: go(p.c), a: p.a && go(p.a) };
}
export function planes(px: Uint8ClampedArray | Uint8Array, w: number, h: number): Planes {
  const n = w * h, y = new Float32Array(n), c = new Float32Array(n);
  let least = 255, most = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = px[j]!, g = px[j + 1]!, b = px[j + 2]!, a = px[j + 3]!, v = .299 * r + .587 * g + .114 * b;
    y[i] = v; c[i] = .564 * (b - v); if (a < least) least = a; if (a > most) most = a;
  }
  let a: Float32Array | null = null;
  if (least !== most) { a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = px[i * 4 + 3]!; }
  return { w, h, y, c, a };
}

/** A plane with the picture taken out as far as can be: only fine changes, each weighed by (mark expected there) / (noise there).
 *  `gain` is what a mark of full strength leaves on average. */
export interface Clean { data: Float32Array; gain: number }
/** Noise power assumed where the picture is smooth: rounding and what packing leaves. */
const QUIET = 2;
export function clean(src: Float32Array, level: Float32Array, w: number, h: number, wide: number, kind: 'y' | 'c' | 'a'): Clean {
  const low = box(src, w, h, wide), busy = busyness(src, w, h, wide), data = new Float32Array(src.length);
  let gain = 0, most = 0;
  for (let i = 0; i < data.length; i++) {
    const b = busy[i]!, lum = level[i]!, m = kind === 'y' ? strengthY(lum, b) : kind === 'c' ? strengthC(lum, b) : .4;
    const v = b * b + QUIET, s = Math.sqrt(v) * 2.5;
    let d = src[i]! - low[i]!; d = d > s ? s : d < -s ? -s : d;
    if (d > most) most = d;
    data[i] = d * m / v; gain += m * m / v;
  }
  // A plane with nothing in it (blue-yellow of a grey picture) must not count as a perfect one.
  if (most < .2) return { data: data.fill(0), gain: 0 };
  return { data, gain: gain / data.length };
}
