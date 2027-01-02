import { failed, succeeded, type Result } from '../../../core/result';
import { REC709_LUMA, srgbToLinearScalar } from '../../../core/physics/light/srgb.twin';
import type { Picture, EyeError, Difference, Flicker, Ghost } from './picture-data.dev';
import { quantile, median, round } from '../frame/stats.dev';

type Plane = Float32Array;
export const LUMA: readonly [number, number, number] = [REC709_LUMA[0]!, REC709_LUMA[1]!, REC709_LUMA[2]!];
function luma(p: Picture): Plane {
  const n = p.width * p.height, out = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) out[i] = LUMA[0] * p.data[k]! + LUMA[1] * p.data[k + 1]! + LUMA[2] * p.data[k + 2]!;
  return out;
}
function colours(p: Picture): [Plane, Plane] {
  const n = p.width * p.height, a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) { a[i] = (p.data[k]! - p.data[k + 1]!) / 2; b[i] = (p.data[k + 2]! - (p.data[k]! + p.data[k + 1]!) / 2) / 2; }
  return [a, b];
}
function blur(src: Plane, w: number, h: number, sigma: number): Plane {
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)), k = 1 / (2 * r + 1); let a = src;
  const pass = (from: Plane, lines: number, length: number, step: number, next: number) => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      const o = l * next, at = (i: number) => from[o + Math.min(length - 1, Math.max(0, i)) * step]!; let s = 0;
      for (let i = -r; i <= r; i++) s += at(i);
      for (let i = 0; i < length; i++) { to[o + i * step] = s * k; s += at(i + r + 1) - at(i - r); }
    }
    return to;
  };
  for (let i = 0; i < 3; i++) { a = pass(a, h, w, 1, w); a = pass(a, w, h, w, 1); }
  return a;
}
type SizeFault = { kind: 'size'; width: number; height: number; message: string };
function same(a: Picture, ...others: Picture[]): Result<void, SizeFault> {
  for (const b of others) if (a.width !== b.width || a.height !== b.height) {
    return failed({ kind: 'size', width: b.width, height: b.height,
      message: `pictures differ in size: ${a.width} x ${a.height} and ${b.width} x ${b.height}` });
  }
  return succeeded(undefined);
}

/** Share of the sensitivity of the eye at `cpd` cycles a degree, of its best (Mannos and Sakrison 1974). */
export const sensitivity = (cpd: number) => 2.6 * (.0192 + .114 * cpd) * Math.exp(-((.114 * cpd) ** 1.1)) / .981;
const JUST_SEEN = 1;
const PEAK = .47;
export function eyeError(reference: Picture, shown: Picture, pixelsPerDegree = 60): Result<EyeError, SizeFault> {
  const size = same(reference, shown);
  if (!size.ok) return size;
  const { width: w, height: h } = reference, n = w * h, total = new Float32Array(n);
  const add = (a: Plane, b: Plane, weight: number) => {
    let ra = a, rb = b;
    for (const sigma of [1, 2, 4, 8, 16]) {
      const na = blur(a, w, h, sigma), nb = blur(b, w, h, sigma), band = new Float32Array(n);
      for (let i = 0; i < n; i++) band[i] = Math.abs(ra[i]! - na[i]!);
      const busy = blur(band, w, h, 2 * sigma), seen = weight * sensitivity(.306 * pixelsPerDegree / sigma) / (sigma > 1 ? PEAK : 1) / JUST_SEEN;
      for (let i = 0; i < n; i++) { const e = Math.abs(rb[i]! - nb[i]! - ra[i]! + na[i]!) * seen; total[i] = Math.hypot(total[i]!, e / (1 + .5 * busy[i]! * seen)); }
      ra = na; rb = nb;
    }
  };
  add(luma(reference), luma(shown), 1);
  const [a, b] = colours(reference), [c, d] = colours(shown); add(a, c, .5); add(b, d, .3);
  let seen = 0; for (const x of total) if (x > 1) seen++;
  return succeeded({ seen: round(seen / n, 5), strong: round(quantile(total, .99), 2) });
}
export const linear = Float64Array.from({ length: 256 }, (_, i) => srgbToLinearScalar(i / 255));

// source: tools/universe/compare.py
function detail(a: Plane, b: Plane, w: number, h: number): [number | null, number | null] {
  const P = 27, typical = (x: Plane) => {
    const x4 = blur(x, w, h, 4), x16 = blur(x, w, h, 16);
    return [[x, x4], [x4, x16]].map(([p, q]) => {
      const out: number[] = [];
      for (let y = 0; y + P <= h; y += P) for (let u = 0; u + P <= w; u += P) { const t: number[] = []; for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const k = (y + j) * w + u + i; t.push(Math.abs(p![k]! - q![k]!)); } out.push(median(t)); }
      return out;
    });
  };
  const A = typical(a), B = typical(b);
  return [0, 1].map(s => { const r = A[s]!.map((x, i) => [x, B[s]![i]!] as const).filter(([x]) => x > .05); return r.length < 4 ? null : round(median(r.map(([x, y]) => y / x)), 3); }) as [number | null, number | null];
}

export function difference(reference: Picture, shown: Picture, pixelsPerDegree = 60): Result<Difference, SizeFault> {
  const eye = eyeError(reference, shown, pixelsPerDegree);
  if (!eye.ok) return eye;
  const { width: w, height: h } = reference, n = w * h, levels = new Uint32Array(256); let worst = -1, at = 0, la = 0, lb = 0;
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    let m = 0; for (let c = 0; c < 3; c++) { const x = reference.data[k + c]!, y = shown.data[k + c]!; m = Math.max(m, Math.abs(x - y)); la += LUMA[c]! * linear[x]!; lb += LUMA[c]! * linear[y]!; }
    levels[m]!++; if (m > worst) { worst = m; at = i; }
  }
  let left = Math.ceil(n * .01), p99 = 255; while (p99 > 0 && (left -= levels[p99]!) > 0) p99--;
  return succeeded({ over2: round(1 - (levels[0]! + levels[1]! + levels[2]!) / n, 5), p99, worst, at: [at % w, Math.floor(at / w)], eye: eye.value,
    detail: detail(luma(reference), luma(shown), w, h), light: la > 0 ? round(lb / la, 5) : null });
}
/** Two neighbouring frames, each with its own reference: what moves in the picture though nothing in the scene does it. */
export function flicker(before: Picture, beforeRef: Picture, now: Picture, nowRef: Picture): Result<Flicker, SizeFault> {
  const size = same(before, beforeRef, now, nowRef);
  if (!size.ok) return size;
  const n = before.width * before.height; let sum = 0, jumped = 0;
  for (let i = 0, k = 0; i < n; i++, k += 4) { let m = 0; for (let c = 0; c < 3; c++) { const x = now.data[k + c]! - nowRef.data[k + c]! - before.data[k + c]! + beforeRef.data[k + c]!; sum += x * x; m = Math.max(m, Math.abs(x)); } if (m > 4) jumped++; }
  return succeeded({ rms: round(Math.sqrt(sum / (3 * n))), jumped: round(jumped / n, 5) });
}
export function ghosting(before: Picture, now: Picture, after: Picture, shown: Picture): Result<Ghost | null, SizeFault> {
  const size = same(before, now, after, shown);
  if (!size.ok) return size;
  const { width: w, height: h } = now, N = 8, cells = Array.from({ length: N * N }, () => ({ oo: 0, os: 0, ss: 0, eo: 0, es: 0, n: 0, moved: 0 }));
  const [p, r, q, x] = [before, now, after, shown].map(luma) as [Plane, Plane, Plane, Plane];
  for (let y = 0; y < h; y++) for (let u = 0; u < w; u++) {
    const i = y * w + u, a = p[i]! - r[i]!, b = q[i]! - r[i]!, o = (a - b) / 2, s = (a + b) / 2, e = x[i]! - r[i]!, c = cells[Math.floor(y * N / h) * N + Math.floor(u * N / w)]!;
    c.oo += o * o; c.os += o * s; c.ss += s * s; c.eo += e * o; c.es += e * s; c.n++; if (Math.abs(a) > 3) c.moved++;
  }
  const solve = (c: { oo: number; os: number; ss: number; eo: number; es: number }) => { const ss = c.ss + 1e-3 * c.oo + 1e-9, det = c.oo * ss - c.os * c.os; return det > 1e-3 * c.oo * ss ? (c.eo * ss - c.es * c.os) / det : NaN; };
  const good = cells.filter(c => c.moved > Math.max(8, .002 * c.n)), all = good.reduce((s, c) => ({ oo: s.oo + c.oo, os: s.os + c.os, ss: s.ss + c.ss, eo: s.eo + c.eo, es: s.es + c.es }), { oo: 0, os: 0, ss: 0, eo: 0, es: 0 });
  const share = solve(all), each = good.map(solve).filter(Number.isFinite);
  return succeeded(good.length && Number.isFinite(share) ? { share: round(share), worst: round(quantile(each, .9)), parts: good.length } : null);
}

// source: OURS, how smooth the edges of things are against black: of the places where light of some pixels ends at black of some pixels, the share with a pixel between the two. Coverage puts one there on nine of ten; a picture of one look on none.
export function blackEdges({ width: w, height: h, data }: Picture): { edges: number; smooth: number | null } {
  const run = 4, light = (k: number) => LUMA[0] * linear[data[k]!]! + LUMA[1] * linear[data[k + 1]!]! + LUMA[2] * linear[data[k + 2]!]!;
  let edges = 0, smooth = 0;
  const along = (lines: number, length: number, step: number, next: number) => {
    const line = new Float64Array(length);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < length; i++) line[i] = light(4 * (l * next + i * step));
      for (let i = run; i + run + 1 < length; i++) for (const way of [1, -1]) {
        const at = (k: number) => line[i + way * k]!, body = at(-1);
        // source: OURS, a body of even light of at least a hundredth of white, and black of under a fiftieth of it
        if (body < 0.01 || at(0) > 0.92 * body) continue;
        let even = true;
        for (let k = 2; k <= run; k++) even &&= Math.abs(at(-k) / body - 1) < 0.25;
        for (let k = 1; k <= run; k++) even &&= at(k) < 0.02 * body;
        if (!even) continue;
        edges++;
        if (at(0) > 0.08 * body) smooth++;
      }
    }
  };
  along(h, w, 1, w);
  along(w, h, w, 1);
  return { edges, smooth: edges < 50 ? null : round(smooth / edges, 3) };
}

export function differencePicture(reference: Picture, shown: Picture, gain = 16): Result<Picture, SizeFault> {
  const size = same(reference, shown);
  if (!size.ok) return size;
  const data = new Uint8ClampedArray(reference.data.length);
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : 128 + gain * (shown.data[i]! - reference.data[i]!);
  return succeeded({ width: reference.width, height: reference.height, data });
}
