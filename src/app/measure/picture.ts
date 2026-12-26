// What a faster frame costs in quality. Pictures are 8-bit display levels, as a screen shows them; the reference is the same
// engine, same pose, settled. None of these numbers is a gate by itself: the pictures are always kept, and a person decides on look.
import { quantile, median, round } from './stats';

/** RGBA, 8 bits. */
export interface Picture { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

type Plane = Float32Array;
export const LUMA = [.2126, .7152, .0722] as const;
function luma(p: Picture): Plane {
  const n = p.width * p.height, out = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) out[i] = LUMA[0] * p.data[k]! + LUMA[1] * p.data[k + 1]! + LUMA[2] * p.data[k + 2]!;
  return out;
}
/** Red against green and blue against yellow, in levels. */
function colours(p: Picture): [Plane, Plane] {
  const n = p.width * p.height, a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) { a[i] = (p.data[k]! - p.data[k + 1]!) / 2; b[i] = (p.data[k + 2]! - (p.data[k]! + p.data[k + 1]!) / 2) / 2; }
  return [a, b];
}
/** Three running means along each axis are close to a Gaussian of this width, at a cost that does not grow with it. */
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
const same = (a: Picture, b: Picture) => { if (a.width !== b.width || a.height !== b.height) throw Error(`pictures differ in size: ${a.width} x ${a.height} and ${b.width} x ${b.height}`); };

/** Share of the sensitivity of the eye at `cpd` cycles a degree, of its best (Mannos and Sakrison 1974). */
export const sensitivity = (cpd: number) => 2.6 * (.0192 + .114 * cpd) * Math.exp(-((.114 * cpd) ** 1.1)) / .981;
/** Differences of `levels` that can just be seen where the eye is best, on an even ground. */
const JUST_SEEN = 1;
/** A band between two Gaussians of width s / 2 and s lets most through at 0.306 / s cycles a pixel, and there this share. */
const PEAK = .47;

export interface EyeError { /** Share of the picture where the difference can be seen. */ seen: number; /** 99th percentile, in just visible steps. */ strong: number }
/**
 * Differences as an eye takes them: split by size on the screen, each size weighted by how well it is seen at this many pixels a
 * degree, and hidden in part where the reference itself is busy at that size. An estimate, built on two standard laws; not a model of vision.
 */
export function eyeError(reference: Picture, shown: Picture, pixelsPerDegree = 60): EyeError {
  same(reference, shown); const { width: w, height: h } = reference, n = w * h, total = new Float32Array(n);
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
  return { seen: round(seen / n, 5), strong: round(quantile(total, .99), 2) };
}

export interface Difference {
  /** Share of pixels whose worst channel is off by more than 2 of 255 levels. A guide, not a gate. */ over2: number;
  p99: number; worst: number; at: [number, number];
  eye: EyeError;
  /** Typical contrast of the picture over the reference's, at 1 to 4 and 4 to 16 pixels: 1 is as sharp, below 1 softer. Null where the picture is empty. */
  detail: [number | null, number | null];
  /** All light, over the reference's. */ light: number | null;
}
export const linear = Float64Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });

/** As tools/universe/compare.py: the median over parts, each by its own median, so a few bright stars do not count. */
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

export function difference(reference: Picture, shown: Picture, pixelsPerDegree = 60): Difference {
  same(reference, shown); const { width: w, height: h } = reference, n = w * h, levels = new Uint32Array(256); let worst = -1, at = 0, la = 0, lb = 0;
  for (let i = 0, k = 0; i < n; i++, k += 4) {
    let m = 0; for (let c = 0; c < 3; c++) { const x = reference.data[k + c]!, y = shown.data[k + c]!; m = Math.max(m, Math.abs(x - y)); la += LUMA[c]! * linear[x]!; lb += LUMA[c]! * linear[y]!; }
    levels[m]!++; if (m > worst) { worst = m; at = i; }
  }
  let left = Math.ceil(n * .01), p99 = 255; while (p99 > 0 && (left -= levels[p99]!) > 0) p99--;
  return { over2: round(1 - (levels[0]! + levels[1]! + levels[2]!) / n, 5), p99, worst, at: [at % w, Math.floor(at / w)], eye: eyeError(reference, shown, pixelsPerDegree),
    detail: detail(luma(reference), luma(shown), w, h), light: la > 0 ? round(lb / la, 5) : null };
}

export interface Flicker { /** RMS over pixels of the change of the error from one frame to the next, in levels. */ rms: number; /** Share of pixels whose error jumped by more than 4 levels. */ jumped: number }
/** Two neighbouring frames, each with its own reference: what moves in the picture though nothing in the scene does it. */
export function flicker(before: Picture, beforeRef: Picture, now: Picture, nowRef: Picture): Flicker {
  for (const p of [beforeRef, now, nowRef]) same(before, p);
  const n = before.width * before.height; let sum = 0, jumped = 0;
  for (let i = 0, k = 0; i < n; i++, k += 4) { let m = 0; for (let c = 0; c < 3; c++) { const x = now.data[k + c]! - nowRef.data[k + c]! - before.data[k + c]! + beforeRef.data[k + c]!; sum += x * x; m = Math.max(m, Math.abs(x)); } if (m > 4) jumped++; }
  return { rms: round(Math.sqrt(sum / (3 * n))), jumped: round(jumped / n, 5) };
}

export interface Ghost { /** Share of the frame before that is still in this one. */ share: number; /** The same in the worst tenth of the picture's parts. */ worst: number; /** Parts of the picture with enough motion to judge by. */ parts: number }
/**
 * How much of the last frame hangs in this one. The error is explained by two pictures at once: how the frame BEFORE differs from
 * this one, and how the frame AFTER does. A trail knows only the past. A blur knows both alike, and so does noise in the
 * reference, so the difference of the two shares is the trail alone. Smooth ground looks the same before and after, and says
 * nothing: parts without motion of their own are left out, and null is given if none is left. A strong blur of a sparse star
 * field can show up to 0.1 here by chance (tests): less than that is no finding by itself.
 */
export function ghosting(before: Picture, now: Picture, after: Picture, shown: Picture): Ghost | null {
  for (const p of [now, after, shown]) same(before, p);
  const { width: w, height: h } = now, N = 8, cells = Array.from({ length: N * N }, () => ({ oo: 0, os: 0, ss: 0, eo: 0, es: 0, n: 0, moved: 0 }));
  const [p, r, q, x] = [before, now, after, shown].map(luma) as [Plane, Plane, Plane, Plane];
  for (let y = 0; y < h; y++) for (let u = 0; u < w; u++) {
    const i = y * w + u, a = p[i]! - r[i]!, b = q[i]! - r[i]!, o = (a - b) / 2, s = (a + b) / 2, e = x[i]! - r[i]!, c = cells[Math.floor(y * N / h) * N + Math.floor(u * N / w)]!;
    c.oo += o * o; c.os += o * s; c.ss += s * s; c.eo += e * o; c.es += e * s; c.n++; if (Math.abs(a) > 3) c.moved++;
  }
  // e = a o + b s, and the trail is a: the share of `before` less the share of `after`.
  const solve = (c: { oo: number; os: number; ss: number; eo: number; es: number }) => { const ss = c.ss + 1e-3 * c.oo + 1e-9, det = c.oo * ss - c.os * c.os; return det > 1e-3 * c.oo * ss ? (c.eo * ss - c.es * c.os) / det : NaN; };
  const good = cells.filter(c => c.moved > Math.max(8, .002 * c.n)), all = good.reduce((s, c) => ({ oo: s.oo + c.oo, os: s.os + c.os, ss: s.ss + c.ss, eo: s.eo + c.eo, es: s.es + c.es }), { oo: 0, os: 0, ss: 0, eo: 0, es: 0 });
  const share = solve(all), each = good.map(solve).filter(Number.isFinite);
  return good.length && Number.isFinite(share) ? { share: round(share), worst: round(quantile(each, .9)), parts: good.length } : null;
}

/** RGBA to an 8-bit difference picture: grey, plus `gain` times the difference. */
export function differencePicture(reference: Picture, shown: Picture, gain = 16): Picture {
  same(reference, shown); const data = new Uint8ClampedArray(reference.data.length);
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : 128 + gain * (shown.data[i]! - reference.data[i]!);
  return { width: reference.width, height: reference.height, data };
}
