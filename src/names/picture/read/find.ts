/** Finds scale, turn and mirror of a hidden mark from its pilots' peaks in the picture's power spectrum. */
import { fft2 } from '../fft';
import { clean, type Clean, type Planes } from './planes';
import { layout, PILOTS } from '../tile';

/** `period`: pixels of this picture along one tile; `turn` in radians; the score is in standard deviations of noise. */
export interface Guess { period: number; turn: number; mirror: boolean; score: number }

/** Power over its surroundings on an n x n grid of frequencies, all planes together; 1 is ordinary. */
export function power(p: Planes, parts: Clean[], n: number): Float32Array {
  const hann = Float32Array.from({ length: n }, (_, i) => Math.sin(Math.PI * (i + .5) / n) ** 2);
  const starts = (len: number) => {
    if (len <= n) return [0];
    const k = Math.ceil((len - n) / (n / 2)); return Array.from({ length: k + 1 }, (_, i) => Math.round(i * (len - n) / k));
  };
  const yy = new Float32Array(n * n), cc = new Float32Array(n * n), yc = new Float32Array(n * n);
  const A = parts[0]!, B = parts[1]!, bw = Math.min(n, p.w), bh = Math.min(n, p.h);
  const wx = bw === n ? hann : Float32Array.from({ length: bw }, (_, i) => Math.sin(Math.PI * (i + .5) / bw) ** 2);
  const wy = bh === n ? hann : Float32Array.from({ length: bh }, (_, i) => Math.sin(Math.PI * (i + .5) / bh) ** 2);
  for (const oy of starts(p.h)) for (const ox of starts(p.w)) {
    const re = new Float32Array(n * n), im = new Float32Array(n * n);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const s = (oy + y) * p.w + ox + x, g = wx[x]! * wy[y]!;
      re[y * n + x] = A.data[s]! * g; im[y * n + x] = B.data[s]! * g;
    }
    fft2(re, im, n, -1, bh);
    for (let v = 0; v <= n / 2; v++) for (let u = 0; u < n; u++) {
      const i = v * n + u, j = (n - v & n - 1) * n + (n - u & n - 1);
      const a = (re[i]! + re[j]!) / 2, b = (im[i]! - im[j]!) / 2, c = (im[i]! + im[j]!) / 2, d = (re[j]! - re[i]!) / 2;
      yy[i]! += a * a + b * b; cc[i]! += c * c + d * d; yc[i]! += a * c + b * d;
    }
  }
  // Surroundings: mean over 17 x 17 on the half plane.
  const half = n / 2 + 1, near = (s: Float32Array) => {
    const o = new Float32Array(n * half), r = 8, m = new Float32Array(n * half);
    for (let v = 0; v < half; v++) {
      let t = 0; for (let u = -r; u <= r; u++) t += s[v * n + (u + n) % n]!;
      for (let u = 0; u < n; u++) { m[v * n + u] = t; t += s[v * n + (u + r + 1) % n]! - s[v * n + (u - r + n) % n]!; }
    }
    for (let u = 0; u < n; u++) {
      const at = (v: number) => v < 0 ? m[-v * n + (n - u) % n]! : m[Math.min(half - 1, v) * n + u]!;
      let t = 0; for (let v = -r; v <= r; v++) t += at(v);
      for (let v = 0; v < half; v++) { o[v * n + u] = t / 289; t += at(v + r + 1) - at(v - r); }
    }
    return o;
  };
  const ny = near(yy), nc = near(cc), out = new Float32Array(n * n);
  const ga = A.gain ** 2, gb = B.gain ** 2;
  for (let v = 0; v < half; v++) for (let u = 0; u < n; u++) {
    const i = v * n + u, a = ny[i]!, b = nc[i]!;
    // Best sum of the two planes: each by its expected share over its noise.
    const p1 = a > 0 ? A.gain / a : 0, p2 = b > 0 ? B.gain / b : 0, base = (a > 0 ? ga / a : 0) + (b > 0 ? gb / b : 0);
    let s = base > 0 ? (p1 * p1 * yy[i]! + p2 * p2 * cc[i]! + 2 * p1 * p2 * yc[i]!) / base : 0;
    if (s > 10) s = 10;
    // The 8 x 8 blocks of JPEG draw their own lines, along the axes at every eighth of the grid.
    const e = n / 8, du = Math.abs(u % e - (u % e > e / 2 ? e : 0)), dv = v % e > e / 2 ? e - v % e : v % e, near0 = Math.min(u, n - u) < n / 32, low0 = v < n / 32;
    if (du <= 1.5 && low0 && !near0 || dv <= 1.5 && near0 && !low0) s = 1;
    out[i] = s; out[(n - v & n - 1) * n + (n - u & n - 1)] = s;
  }
  return out;
}

/** Tries every scale and turn; `upright`: only pictures not turned, or by a quarter. */
export function search(S: Float32Array, n: number, from: number, to: number, keep: number, upright = false): Guess[] {
  const L = layout(), found: Guess[] = [];
  // Mean and spread over the band searched, so that the score is in standard deviations.
  let m = 0, q = 0, c = 0;
  for (let i = 0; i < S.length; i += 7) { m += S[i]!; q += S[i]! * S[i]!; c++; }
  m /= c; const sd = Math.sqrt(Math.max(1e-9, q / c - m * m));
  const most = Math.min(n * 44 / from, n * .48), step = .8 / most, scales = Math.ceil(Math.log(to / from) / step), turns = Math.ceil(Math.PI / step);
  for (let i = 0; i <= scales; i++) {
    const period = from * Math.exp(i * step), f = n / period, limit = n * .47;
    // Only as fine in angle as this scale needs.
    const reach = Math.min(44 * f, limit), ta = Math.min(turns, Math.ceil(Math.PI * reach / .8));
    for (const mirror of [false, true]) for (let j = 0; j < ta; j++) {
      if (upright) { const q = 2 * j / ta, off = Math.abs(q - Math.round(q)); if (off * ta > 2.1) continue; }
      const a = Math.PI * j / ta, cs = Math.cos(a) * f, sn = Math.sin(a) * f, e = mirror ? -1 : 1;
      let s = 0, k = 0;
      for (let z = 0; z < PILOTS; z++) {
        const x = L.pilotK[z]! * e, y = L.pilotL[z]!, u = x * cs - y * sn, v = x * sn + y * cs;
        if (u > limit || u < -limit || v > limit || v < -limit) continue;
        s += S[(Math.round(v) & n - 1) * n + (Math.round(u) & n - 1)]!; k++;
        // Most places are hopeless after a third of the pilots.
        if (z === 31 && s - k * m < sd * .8 * Math.sqrt(k)) { k = 0; break; }
      }
      if (k < 24) continue;
      const score = (s - k * m) / (sd * Math.sqrt(k));
      if (found.length < keep || score > found[found.length - 1]!.score) {
        const same = found.findIndex(g => g.mirror === mirror && Math.abs(Math.log(g.period / period)) < 4 * step && Math.abs(Math.sin(g.turn - a)) < 4 * step);
        if (same >= 0) { if (found[same]!.score >= score) continue; found.splice(same, 1); }
        found.push({ period, turn: a, mirror, score }); found.sort((x, y) => y.score - x.score); found.length = Math.min(found.length, keep);
      }
    }
  }
  return found;
}
/** Climbs from a guess to the top of its peak, reading the spectrum between its points. */
export function sharpen(S: Float32Array, n: number, g: Guess): Guess {
  const L = layout(), limit = n * .47, e = g.mirror ? -1 : 1;
  const value = (period: number, turn: number) => {
    const f = n / period, cs = Math.cos(turn) * f, sn = Math.sin(turn) * f; let s = 0, m = 0;
    for (let z = 0; z < PILOTS; z++) {
      const x = L.pilotK[z]! * e, y = L.pilotL[z]!, u = x * cs - y * sn, v = x * sn + y * cs;
      if (u > limit || u < -limit || v > limit || v < -limit) continue;
      const a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, at = (i: number, j: number) => S[(b + j & n - 1) * n + (a + i & n - 1)]!;
      s += (at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q; m++;
    }
    return m ? s / m : 0;
  };
  let { period, turn } = g, best = value(period, turn), step = .6 / Math.min(44 * n / period, limit);
  for (let i = 0; i < 5; i++, step /= 2) for (let again = true, k = 0; again && k < 8; k++) {
    again = false;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const p = period * (1 + a * step), t = turn + b * step, v = value(p, t); if (v > best) { best = v; period = p; turn = t; again = true; } }
  }
  return { ...g, period, turn };
}
/** The same with all four numbers of a plain linear map free: for a small piece of a picture seen at a slant. Gives pixels a tile: x = a u + b v, y = c u + d v. */
export function lean(S: Float32Array, n: number, g: Guess): [number, number, number, number] {
  const L = layout(), limit = n * .47, f = n / g.period, e = g.mirror ? -1 : 1, c = Math.cos(g.turn) * f, s = Math.sin(g.turn) * f;
  const q = [c * e, -s, s * e, c], value = () => {
    let t = 0, m = 0;
    for (let z = 0; z < PILOTS; z++) {
      const u = q[0]! * L.pilotK[z]! + q[1]! * L.pilotL[z]!, v = q[2]! * L.pilotK[z]! + q[3]! * L.pilotL[z]!;
      if (u > limit || u < -limit || v > limit || v < -limit) continue;
      const a = Math.floor(u), b = Math.floor(v), x = u - a, y = v - b, at = (i: number, j: number) => S[(b + j & n - 1) * n + (a + i & n - 1)]!;
      t += (at(0, 0) * (1 - x) + at(1, 0) * x) * (1 - y) + (at(0, 1) * (1 - x) + at(1, 1) * x) * y; m++;
    }
    return m ? t / m : 0;
  };
  // First a coarse look round, as far as a tenth off, then uphill.
  const start = q.slice(), tries: { q: number[]; v: number }[] = [], r = 1.5 / 44 * 1, k = 3;
  for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (let l = -k; l <= k; l++) for (let m = -k; m <= k; m++) { [i, j, l, m].forEach((x, a) => { q[a] = start[a]! + x * r * f / 1.7; }); tries.push({ q: q.slice(), v: value() }); }
  tries.sort((a, b) => b.v - a.v); let top = { q: start, v: -1 };
  for (const t of tries.slice(0, 12)) {
    for (let a = 0; a < 4; a++) q[a] = t.q[a]!; let best = t.v;
    for (let h = .7 / 44; h > .02 / 44; h /= 2) for (let again = true, i = 0; again && i < 12; i++) { again = false; for (let a = 0; a < 4; a++) for (const w of [h, -h]) { q[a]! += w; const v = value(); if (v > best) { best = v; again = true; break; } q[a]! -= w; } }
    if (best > top.v) top = { q: q.slice(), v: best };
  }
  const [a, b, d, h] = top.q as [number, number, number, number], det = a * h - b * d;
  return [n * h / det, -n * d / det, -n * b / det, n * a / det];
}
export function cleanAll(p: Planes, period: number): Clean[] {
  const wide = Math.max(2, Math.round(period / 16));
  const out = [clean(p.y, p.y, p.w, p.h, wide, 'y'), clean(p.c, p.y, p.w, p.h, wide, 'c')];
  if (p.a) out.push(clean(p.a, p.y, p.w, p.h, wide, 'a'));
  return out;
}
