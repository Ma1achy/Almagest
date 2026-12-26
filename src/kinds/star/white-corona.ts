/**
 * A magnetic star's corona in white light: starlight sent on by its electrons, a millionth of the disc, seen once something covers that. Helmets of closed lines, streamers along the folded sheet where the field changes sign, plumes, and masses of gas
 * thrown out as a twisted rope behind a front. From cloud/stars-look-3 (stars-look/others.h `corona_ray`, `front_at`, `front_mean`, `belt_at`; scenes.py `eclipse`, `rope`, `front`, `v_cme`; threads.py `rope_threads`). The study follows a field line at
 * each step of a ray; here a job follows them once from a grid of places, and corona.wgsl reads where each lands and how long it is.
 */
import { draw } from '../../core/chain';
import type { JobSource } from '../../engine/jobs';
import { steps, window, words, type Moment } from '../../universe/clock';
import type { V3 } from '../../core/sunlight';
import { dice, POINTS, wave } from './star-threads';
import type { BodyFrame } from '../../engine/body/frame';
import { LAYER_TEXELS } from '../../engine/body/tables';

/** Places of the grid: heights, evenly in the square root, latitudes and longitudes. Then the field on the source surface, latitudes and longitudes. */
export const GRID = { up: 16, lat: 40, lon: 80, beltLat: 32, beltLon: 64 } as const;
export const LINE_LAYERS = Math.ceil(GRID.up * GRID.lat * GRID.lon / LAYER_TEXELS), WHITE_LAYERS = LINE_LAYERS + 1;
export interface LineAsk { m: V3; rss: number; /** place and strength, four numbers each */ poles: number[] }
export interface LinesMade { /** foot of the line and its length in radii, OPEN for one that does not come back */ lines: Float32Array<ArrayBuffer>; /** field out of the source surface, over its own spread */ belt: Float32Array<ArrayBuffer> }
export const OPEN = 9;
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (a: V3, k: number, b: V3): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), round = (la: number, lo: number): V3 => [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
/** Far from a group its many poles act as a few: those of one sign in one patch of `size` radians become one, at their middle. */
export function fewer(poles: readonly { at: V3; q: number }[], size = .12): number[] {
  const bins = new Map<string, [number, number, number, number]>();
  for (const { at, q } of poles) { const r = len(at), k = `${Math.sign(q)}|${r > 1.5 ? 1 : 0}|${at.map(x => Math.floor(x / r / size)).join()}`, b = bins.get(k) ?? [0, 0, 0, 0], w = Math.abs(q); b[0] += w * at[0]; b[1] += w * at[1]; b[2] += w * at[2]; b[3] += w; bins.set(k, b); }
  return [...bins].flatMap(([k, b]) => b[3] > 0 ? [b[0] / b[3], b[1] / b[3], b[2] / b[3], k[0] === '-' ? -b[3] : b[3]].map(x => Number(x.toPrecision(6))) : []);
}
function field(a: LineAsk, x: number, y: number, z: number, o: V3): V3 {
  const { m, rss, poles: q } = a, r2 = x * x + y * y + z * z, r = Math.sqrt(r2), k = 3 * (x * m[0] + y * m[1] + z * m[2]) / (r2 * r2 * r), c = 1 / (r2 * r) - 1 / rss ** 3; let bx = x * k - m[0] * c, by = y * k - m[1] * c, bz = z * k - m[2] * c;
  for (let i = 0; i < q.length; i += 4) { const X = x - q[i]!, Y = y - q[i + 1]!, Z = z - q[i + 2]!, l = X * X + Y * Y + Z * Z, w = q[i + 3]! / (l * Math.sqrt(l)); bx += w * X; by += w * Y; bz += w * Z; }
  o[0] = bx; o[1] = by; o[2] = bz; return o;
}
/** From p along the field (dir 1) or against it: where it meets the star, or null once it is past the source surface; and the way there (solar.h `walk`). */
function walk(a: LineAsk, p: V3, dir: number): { end: V3 | null; way: number } {
  let way = 0; const k: V3 = [0, 0, 0];
  for (let n = 0; n < 160; n++) {
    const r = len(p), h = r - 1; if (h <= 0) return { end: unit(p), way }; if (r > a.rss) return { end: null, way };
    const ds = clamp(.22 * h + .0016, .0016, .12); field(a, p[0], p[1], p[2], k); let l = dir / (len(k) || 1); const q = go(p, .5 * ds * l, k); field(a, q[0], q[1], q[2], k); l = dir / (len(k) || 1); const z = go(p, ds * l, k), rz = len(z);
    if (rz < 1) { const f = h / Math.max(h - (rz - 1), 1e-9); return { end: unit([p[0] + (z[0] - p[0]) * f, p[1] + (z[1] - p[1]) * f, p[2] + (z[2] - p[2]) * f]), way: way + ds * f }; } p = z; way += ds;
  }
  return { end: null, way };
}
export function followLines(a: LineAsk): LinesMade {
  const { up, lat, lon, beltLat, beltLon } = GRID, lines = new Float32Array(4 * LAYER_TEXELS * LINE_LAYERS), belt = new Float32Array(4 * LAYER_TEXELS); let i = 0;
  for (let k = 0; k < up; k++) for (let j = 0; j < lat; j++) for (let n = 0; n < lon; n++, i += 4) {
    const r = 1.002 + (a.rss * .985 - 1.002) * (k / (up - 1)) ** 2, d = round(((j + .5) / lat - .5) * Math.PI, 2 * Math.PI * n / lon), p: V3 = [r * d[0], r * d[1], r * d[2]], back = walk(a, p, -1), on = walk(a, p, 1), foot = back.end ?? on.end ?? d;
    lines.set([...foot, back.end && on.end ? Math.min(back.way + on.way, OPEN) : OPEN], i);
  }
  const b: V3 = [0, 0, 0]; let sum = 0, many = 0;
  for (let j = 0; j < beltLat; j++) for (let n = 0; n < beltLon; n++) { const la = ((j + .5) / beltLat - .5) * Math.PI, d = round(la, 2 * Math.PI * n / beltLon), s = .98 * a.rss, v = dot(field(a, s * d[0], s * d[1], s * d[2], b), d); belt[4 * (j * beltLon + n)] = v; sum += v * v * Math.cos(la); many += Math.cos(la); }
  const rms = Math.sqrt(sum / many) || 1; for (let n = 0; n < beltLat * beltLon; n++) belt[4 * n]! /= rms;
  return { lines, belt };
}
export const lineJobs: JobSource & { jobs: { follow: { estimateMs: number; run(r: LineAsk): LinesMade } } } = { id: 'white-corona', jobs: { follow: { estimateMs: 12000, run: followLines } } };

/** Gas thrown out of a star: a rope of twisted field behind a front, and a shock before it. Lengths in radii, on the star's axes. */
export interface Eruption { /** where it goes */ way: V3; /** along the rope's legs */ along: V3; /** how far the front has come */ nose: number; wide: number; deep: number; /** electrons a cm3 at the front, over r^2 */ mass: number; shock: number; seed: number; /** the rope's top, its electrons */ top: number; rope: number; twist: number; core: number }
/** The study's (scenes.py `v_cme`), 7.6 radii out. */
export const EJECTION: Eruption = { way: unit([.25, -1, .3]), along: [1, .3, .55], nose: 7.6, wide: 3.2, deep: 2.4, mass: 1e8, shock: 1.17, seed: 5, top: 5.2, rope: 9e6, twist: 1.1, core: .42 };
/** The same one when its front is `nose` radii out: its shape stays, its gas thins as it spreads. */
export function grown(e: Eruption, nose: number): Eruption { const k = nose / e.nose, thin = 1 / (k * k); return { ...e, nose, wide: e.wide * k, deep: e.deep * k, top: 1 + (e.top - 1) * (nose - 1) / (e.nose - 1), rope: e.rope * thin * thin * k, mass: e.mass }; }
/** Those under way at a moment: chances of one each eight hours, over the regions there are; some 3 to 5 a day at the Sun's most active [M, from memory], fewer with fewer regions; 350 to 1600 km/s. `mm`: radius. */
export function eruptionsAt(seed: number, regions: readonly { plus: V3; minus: V3; uid: number }[], mm: number, t: Moment): Eruption[] {
  const out: Eruption[] = [], long = 8 * 3600; if (!regions.length) return out;
  for (let k = 0; k < 2; k++) {
    const w = window(t, steps(long), steps(long / 2 * k)), [n] = words(w.number), u = (use: string) => draw(seed, `eruption.${use}`, 2 * n + k); if (u('is') > Math.min(.8, .04 * regions.length)) continue;
    const speed = 350 * (1600 / 350) ** u('speed'), nose = 1 + (w.share - .3 * u('at')) * long * speed / 1e3 / mm; if (nose < 1.15 || nose > 16) continue;
    const p = regions[Math.floor(u('where') * Math.min(12, regions.length))]!, way = unit(go(p.plus, 1, p.minus)); out.push({ ...grown({ ...EJECTION, way, along: go(p.plus, -1, p.minus), wide: EJECTION.wide * (.7 + .5 * u('wide')), deep: EJECTION.deep * (.7 + .5 * u('deep')), mass: EJECTION.mass * 10 ** (.9 * (u('mass') - .6)), twist: 1.1 * (u('hand') < .5 ? -1 : 1) }, nose), seed: Math.floor(4096 * u('seed')) });
  }
  return out;
}
const axesOf = (e: Eruption): [V3, V3] => { const k = unit(e.way); return [k, unit(go(e.along, -dot(e.along, k), k))]; };
/** Three rows of corona.wgsl. */
export const frontRows = (e: Eruption): number[] => { const [k, a] = axesOf(e); return [...k, e.nose, ...a, e.wide, e.deep, e.mass, e.shock, e.seed]; };
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The rope's lines as threads: a core of a few tangled strands low in it, and a sparse net round the hollow; each point's light is what its electrons send on of the disc's, for the eye given, in radii. */
export function ropeThreads(e: Eruption, eye: V3, radiusMm: number, many = 1500): Float32Array<ArrayBuffer> {
  const [k, a] = axesOf(e), h = e.top, legs = .16, N = 961, U = Array.from({ length: N }, (_, i) => 2 * i / (N - 1) - 1), cen = 1 + (h - 1) * .58, rad = (h - 1) * .42, end = .62 * (Math.PI / 2 + .55), width = .5, e0 = cen + rad * Math.cos(end), e1 = rad * Math.sin(end) * width * 2;
  let X = U.map(u => { const v = Math.abs(u), f = (v - .62) / .38; return v < .62 ? cen + rad * Math.cos(u * (Math.PI / 2 + .55)) : e0 + (.97 - e0) * f; }), Y = U.map(u => { const v = Math.abs(u), f = (v - .62) / .38; return v < .62 ? rad * Math.sin(u * (Math.PI / 2 + .55)) * width * 2 : Math.sign(u) * (e1 + (legs - e1) * (3 * f * f - 2 * f ** 3)); });
  const R = Math.floor(N / 10), ker = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-(((i / R - 1) * 2.5) ** 2))), all = ker.reduce((s, x) => s + x, 0), soft = (v: number[]) => v.map((_, i) => { let s = 0; for (let j = -R; j <= R; j++) { const n = i + j; s += ker[j + R]! * (n < 0 ? 2 * v[0]! - v[-n]! : n >= N ? 2 * v[N - 1]! - v[2 * N - 2 - n]! : v[n]!); } return s / all; });
  X = soft(X).map(x => Math.max(x, .97)); Y = soft(Y); const M = POINTS, S = [0]; for (let i = 1; i < N; i++) S.push(S[i - 1]! + Math.hypot(X[i]! - X[i - 1]!, Y[i]! - Y[i - 1]!));
  const whole = S[N - 1]!, at: { c: V3; a: number; no: V3; bi: V3; s: number }[] = []; const b = cross(a, k);
  for (let i = 0, j = 0; i < M; i++) {
    const s = whole * i / (M - 1); while (j < N - 2 && S[j + 1]! < s) j++; const f = clamp((s - S[j]!) / Math.max(S[j + 1]! - S[j]!, 1e-9), 0, 1), x = X[j]! + (X[j + 1]! - X[j]!) * f, y = Y[j]! + (Y[j + 1]! - Y[j]!) * f, tan = unit(go([k[0] * (X[j + 1]! - X[j]!), k[1] * (X[j + 1]! - X[j]!), k[2] * (X[j + 1]! - X[j]!)], Y[j + 1]! - Y[j]!, a)), c = go([x * k[0], x * k[1], x * k[2]], y, a), r = len(c);
    // One frame for the whole rope: its normal lies in the plane of the arch, away from the star's side.
    let no = unit(cross(b, tan)); if (i === 0 && dot(unit(cross(b, unit(a))), k) < 0) no = [-no[0], -no[1], -no[2]]; else if (dot(unit(cross(b, unit(a))), k) < 0) no = [-no[0], -no[1], -no[2]];
    at.push({ c, a: .36 * rad * 1.35 * (.16 + .84 * ease(1, .55 * h + .5, r)) + .03, no, bi: cross(tan, no), s });
  }
  const g = dice(e.seed ^ 80), K = 9, T = 26, nc = Math.trunc(many * .62), out = new Float32Array(8 * M * many), us = at.map((_, i) => i / (M - 1)), curves = (n: number, bends: number) => Array.from({ length: n }, () => { const w = wave(g, bends); return us.map(w); });
  const ck = curves(K, 6), cs = curves(K, 6), ph = Array.from({ length: K }, () => g.u() * 2 * Math.PI), rk = Array.from({ length: K }, () => g.even(.05, .24)), sag = curves(1, 3)[0]!, patch = curves(K, 6), th = Array.from({ length: T }, () => 6.28 * g.u()), rs = Array.from({ length: T }, () => Math.sqrt(g.even(.05, .85))), wv = curves(T, 5), wp = curves(T, 5);
  for (let n = 0; n < many; n++) {
    const inner = n < nc, own = inner ? Math.floor(g.u() * (n < nc / 3 ? 3 : K)) : Math.floor(g.u() * T), w1 = wave(g, inner ? 7 : 5), w2 = wave(g, inner ? 7 : 5), w3 = wave(g, inner ? 9 : 6), loose = g.even(.012, .055), s0 = loose * g.n(), s1 = loose * g.n(), turn = 6.28 * g.u(), bright = inner ? .7 * g.n() : -.3 + .8 * g.n(), t0 = th[own % T]! + .22 * g.n(), r2 = (rs[own % T] ?? 0) + .022 * g.n();
    at.forEach((p, i) => {
      const u = us[i]!, tw = e.twist * p.s; let x: number, y: number, E: number;
      if (inner) { const an = ph[own]! + 1.7 * tw * (1 - rk[own]!), sa = 2.4 * tw + turn; x = -.42 + .1 * sag[i]! + rk[own]! * Math.cos(an) + .11 * ck[own]![i]! + s0 * Math.cos(sa) - s1 * Math.sin(sa) + .006 * w1(u); y = rk[own]! * Math.sin(an) + .11 * cs[own]![i]! + s0 * Math.sin(sa) + s1 * Math.cos(sa) + .006 * w2(u); E = 3.6 * e.core * Math.exp(patch[own]![i]! + .8 * w3(u) + bright) * (.18 + .82 * Math.exp(-(((u - .5) / .3) ** 2))); }
      else { const an = t0 + tw * (1.25 - .45 * r2 * r2) + .05 * wv[own]![i]!; x = r2 * Math.cos(an) + .008 * w1(u); y = r2 * Math.sin(an) + .008 * w2(u); E = 1.5 * .12 * Math.exp(.8 * wp[own]![i]! + bright + .35 * w3(u)); }
      const q = go(go(p.c, p.a * x, p.no), p.a * y, p.bi), r = len(q), c = dot(unit(go(q, -1, eye)), q) / r, rr = Math.max(r, 1.001), bm = Math.sqrt(1 - 1 / (rr * rr));
      // source: Thomson scattering as in co_white, 6.652e-25 cm² times 1e8 cm/Mm.
      const cone = 1 / (rr * rr * (1 + bm));
      const sent = 6.652e-17 * .5 * cone * (cone + bm * .75 * (1 + c * c)) * radiusMm;
      out.set([...q, (inner ? .0085 : .0075) * Math.max(p.a, .12), r > 1.02 ? E * e.rope / p.a ** 2 * sent * 1500 / many : 0, 0, 0, 0], 8 * (n * M + i));
    });
  }
  return out;
}
/** Is a star's disc wholly behind another ball for this eye? Then its corona shows. */
export function covered(f: Pick<BodyFrame, 'order' | 'eyeKm'>, star: (s: BodyFrame['order'][number]) => boolean): boolean {
  return f.order.some((s, i) => { if (!star(s)) return false; const e = f.eyeKm[i]!, d = len(e), size = Math.asin(Math.min(1, s.radiusM / 1e3 / d));
    return f.order.some((o, j) => { if (o === s || o.albedo === undefined) return false; const q = f.eyeKm[j]!, l = len(q); return l < d && Math.acos(clamp(dot(e, q) / d / l, -1, 1)) + .998 * size < Math.asin(Math.min(1, o.radiusM / 1e3 / l)); }); });
}
