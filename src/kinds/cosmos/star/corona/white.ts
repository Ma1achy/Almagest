// source: cloud/stars-look-3 others.h, scenes.py, threads.py
import { draw } from '../../../../core/random/chain';
import { digestText } from '../../../../core/random/mix';
import { atOnce } from '../../../../makers/cosmos/galaxy/slices';
import { recordText, type JobSource } from '../../../../engine/run/jobs/queue';
import { steps, window, words, type Moment } from '../../../../universe/time/clock';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { dice, POINTS, wave } from './threads/lines';
import type { BodyFrame } from '../../../../engine/simulate/worlds/frame';
import { LAYER_TEXELS } from '../../../../engine/render/worlds/layers';
import type { Eruption } from '../../../../makers/cosmos/magnetism/star/look';

export const GRID = { up: 16, lat: 40, lon: 80, beltLat: 32, beltLon: 64 } as const;
export const LINE_LAYERS = Math.ceil(GRID.up * GRID.lat * GRID.lon / LAYER_TEXELS), WHITE_LAYERS = LINE_LAYERS + 1;
export interface LineAsk { m: Vector3; rss: number;   poles: number[] }
export interface LinesMade {   lines: Float32Array<ArrayBuffer>;   belt: Float32Array<ArrayBuffer> }
export const OPEN = 9;
const len = (a: Vector3) => Math.hypot(a[0], a[1], a[2]), unit = (a: Vector3): Vector3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (a: Vector3, k: number, b: Vector3): Vector3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), round = (la: number, lo: number): Vector3 => [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
export function fewer(poles: readonly { at: Vector3; q: number }[], size = .12): number[] {
  const bins = new Map<string, [number, number, number, number]>();
  for (const { at, q } of poles) { const r = len(at), k = `${Math.sign(q)}|${r > 1.5 ? 1 : 0}|${at.map(x => Math.floor(x / r / size)).join()}`, b = bins.get(k) ?? [0, 0, 0, 0], w = Math.abs(q); b[0] += w * at[0]; b[1] += w * at[1]; b[2] += w * at[2]; b[3] += w; bins.set(k, b); }
  return [...bins].flatMap(([k, b]) => b[3] > 0 ? [b[0] / b[3], b[1] / b[3], b[2] / b[3], k[0] === '-' ? -b[3] : b[3]].map(x => Number(x.toPrecision(6))) : []);
}
function field(a: LineAsk, x: number, y: number, z: number, o: Vector3): Vector3 {
  const { m, rss, poles: q } = a, r2 = x * x + y * y + z * z, r = Math.sqrt(r2), k = 3 * (x * m[0] + y * m[1] + z * m[2]) / (r2 * r2 * r), c = 1 / (r2 * r) - 1 / rss ** 3; let bx = x * k - m[0] * c, by = y * k - m[1] * c, bz = z * k - m[2] * c;
  for (let i = 0; i < q.length; i += 4) { const X = x - q[i]!, Y = y - q[i + 1]!, Z = z - q[i + 2]!, l = X * X + Y * Y + Z * Z, w = q[i + 3]! / (l * Math.sqrt(l)); bx += w * X; by += w * Y; bz += w * Z; }
  o[0] = bx; o[1] = by; o[2] = bz; return o;
}
function walk(a: LineAsk, p: Vector3, dir: number): { end: Vector3 | null; way: number } {
  let way = 0, r = len(p); const k: Vector3 = [0, 0, 0];
  for (let n = 0; n < 160; n++) {
    const h = r - 1; if (h <= 0) return { end: unit(p), way }; if (r > a.rss) return { end: null, way };
    const ds = clamp(.22 * h + .0016, .0016, .12); field(a, p[0], p[1], p[2], k); let l = dir / (len(k) || 1); const q = go(p, .5 * ds * l, k); field(a, q[0], q[1], q[2], k); l = dir / (len(k) || 1); const z = go(p, ds * l, k), rz = len(z);
    if (rz < 1) { const f = h / Math.max(h - (rz - 1), 1e-9); return { end: unit([p[0] + (z[0] - p[0]) * f, p[1] + (z[1] - p[1]) * f, p[2] + (z[2] - p[2]) * f]), way: way + ds * f }; }
    p = z;
    r = rz;
    way += ds;
  }
  return { end: null, way };
}
export const followLines = (a: LineAsk): LinesMade => atOnce(followSteps(a));
export function* followSteps(a: LineAsk): Generator<void, LinesMade> {
  const { up, lat, lon, beltLat, beltLon } = GRID, lines = new Float32Array(4 * LAYER_TEXELS * LINE_LAYERS), belt = new Float32Array(4 * LAYER_TEXELS); let i = 0;
  for (let k = 0; k < up; k++) for (let j = 0; j < lat; j++) for (let n = 0; n < lon; n++, i += 4) {
    const r = 1.002 + (a.rss * .985 - 1.002) * (k / (up - 1)) ** 2, d = round(((j + .5) / lat - .5) * Math.PI, 2 * Math.PI * n / lon), p: Vector3 = [r * d[0], r * d[1], r * d[2]], back = walk(a, p, -1), on = walk(a, p, 1), foot = back.end ?? on.end ?? d;
    lines.set([...foot, back.end && on.end ? Math.min(back.way + on.way, OPEN) : OPEN], i);
    yield;
  }
  const b: Vector3 = [0, 0, 0]; let sum = 0, many = 0;
  for (let j = 0; j < beltLat; j++) for (let n = 0; n < beltLon; n++) { const la = ((j + .5) / beltLat - .5) * Math.PI, d = round(la, 2 * Math.PI * n / beltLon), s = .98 * a.rss, v = dot(field(a, s * d[0], s * d[1], s * d[2], b), d); belt[4 * (j * beltLon + n)] = v; sum += v * v * Math.cos(la); many += Math.cos(la); if (n === beltLon - 1) yield; }
  const rms = Math.sqrt(sum / many) || 1; for (let n = 0; n < beltLat * beltLon; n++) belt[4 * n]! /= rms;
  return { lines, belt };
}
// source: MEASURED with node on an M3 under load (1 January 2027): 2.0 s (0 poles) to 5.4 s (69 binned poles), 864 KB
export const lineJobs: JobSource & { jobs: { follow: { estimateMs: number; keep: string; key(r: LineAsk): string; sliceMs(): number; run(r: LineAsk): LinesMade; steps(r: LineAsk): Generator<void, LinesMade> } } } = {
  id: 'white-corona',
  jobs: { follow: { estimateMs: 5000, keep: 'stellar-follow-1', key: (ask: LineAsk) => digestText(recordText(ask)), sliceMs: () => 8, run: followLines, steps: followSteps } },
};

// source: cloud/stars-look-3 scenes.py (v_cme)
export const EJECTION: Eruption = { way: unit([.25, -1, .3]), along: [1, .3, .55], nose: 7.6, wide: 3.2, deep: 2.4, mass: 1e8, shock: 1.17, seed: 5, top: 5.2, rope: 9e6, twist: 1.1, core: .42 };
export function grown(e: Eruption, nose: number): Eruption { const k = nose / e.nose, thin = 1 / (k * k); return { ...e, nose, wide: e.wide * k, deep: e.deep * k, top: 1 + (e.top - 1) * (nose - 1) / (e.nose - 1), rope: e.rope * thin * thin * k, mass: e.mass }; }
// source: ESTIMATE, solar CME rate (3-5/day, 350-1600 km/s)
export function eruptionsAt(seed: number, regions: readonly { plus: Vector3; minus: Vector3; uid: number }[], mm: number, t: Moment): Eruption[] {
  const out: Eruption[] = [], long = 8 * 3600; if (!regions.length) return out;
  for (let k = 0; k < 2; k++) {
    const w = window(t, steps(long), steps(long / 2 * k)), [n] = words(w.number), u = (use: string) => draw(seed, `eruption.${use}`, 2 * n + k); if (u('is') > Math.min(.8, .04 * regions.length)) continue;
    const speed = 350 * (1600 / 350) ** u('speed'), nose = 1 + (w.share - .3 * u('at')) * long * speed / 1e3 / mm; if (nose < 1.15 || nose > 16) continue;
    const p = regions[Math.floor(u('where') * Math.min(12, regions.length))]!, way = unit(go(p.plus, 1, p.minus)); out.push({ ...grown({ ...EJECTION, way, along: go(p.plus, -1, p.minus), wide: EJECTION.wide * (.7 + .5 * u('wide')), deep: EJECTION.deep * (.7 + .5 * u('deep')), mass: EJECTION.mass * 10 ** (.9 * (u('mass') - .6)), twist: 1.1 * (u('hand') < .5 ? -1 : 1) }, nose), seed: Math.floor(4096 * u('seed')) });
  }
  return out;
}
const axesOf = (e: Eruption): [Vector3, Vector3] => { const k = unit(e.way); return [k, unit(go(e.along, -dot(e.along, k), k))]; };
export const frontRows = (e: Eruption): number[] => { const [k, a] = axesOf(e); return [...k, e.nose, ...a, e.wide, e.deep, e.mass, e.shock, e.seed]; };
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export interface RopeAsk { readonly eruption: Eruption; readonly eye: Vector3 }
// source: OURS, the rope is made again when its nose has gone on by a hundredth of its way or the eye by a fiftieth of its own
const NOSE_STEP = .01, EYE_STEP = .02;
export function ropeNear(eruption: Eruption, eye: Vector3): RopeAsk {
  const step = EYE_STEP * 2 ** Math.round(Math.log2(len(eye))), nose = Math.exp(Math.round(Math.log(eruption.nose) / NOSE_STEP) * NOSE_STEP);
  const near = grown(eruption, nose), brief = (x: number) => Number(x.toPrecision(6));
  return { eruption: { ...near, nose: brief(nose), wide: brief(near.wide), deep: brief(near.deep), top: brief(near.top), rope: brief(near.rope) }, eye: eye.map(x => Math.round(x / step) * step) as Vector3 };
}
export const ropeThreads = (e: Eruption, eye: Vector3, many = 1500): Float32Array<ArrayBuffer> => atOnce(ropeSteps(e, eye, many));
export function* ropeSteps(e: Eruption, eye: Vector3, many = 1500): Generator<void, Float32Array<ArrayBuffer>> {
  const [k, a] = axesOf(e), h = e.top, legs = .16, N = 961, U = Array.from({ length: N }, (_, i) => 2 * i / (N - 1) - 1), cen = 1 + (h - 1) * .58, rad = (h - 1) * .42, end = .62 * (Math.PI / 2 + .55), width = .5, e0 = cen + rad * Math.cos(end), e1 = rad * Math.sin(end) * width * 2;
  let X = U.map(u => { const v = Math.abs(u), f = (v - .62) / .38; return v < .62 ? cen + rad * Math.cos(u * (Math.PI / 2 + .55)) : e0 + (.97 - e0) * f; }), Y = U.map(u => { const v = Math.abs(u), f = (v - .62) / .38; return v < .62 ? rad * Math.sin(u * (Math.PI / 2 + .55)) * width * 2 : Math.sign(u) * (e1 + (legs - e1) * (3 * f * f - 2 * f ** 3)); });
  const R = Math.floor(N / 10), ker = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-(((i / R - 1) * 2.5) ** 2))), all = ker.reduce((s, x) => s + x, 0), soft = (v: number[]) => v.map((_, i) => { let s = 0; for (let j = -R; j <= R; j++) { const n = i + j; s += ker[j + R]! * (n < 0 ? 2 * v[0]! - v[-n]! : n >= N ? 2 * v[N - 1]! - v[2 * N - 2 - n]! : v[n]!); } return s / all; });
  X = soft(X).map(x => Math.max(x, .97)); Y = soft(Y); const M = POINTS, S = [0]; for (let i = 1; i < N; i++) S.push(S[i - 1]! + Math.hypot(X[i]! - X[i - 1]!, Y[i]! - Y[i - 1]!));
  const whole = S[N - 1]!, at: { c: Vector3; a: number; no: Vector3; bi: Vector3; s: number }[] = []; const b = cross(a, k);
  for (let i = 0, j = 0; i < M; i++) {
    const s = whole * i / (M - 1); while (j < N - 2 && S[j + 1]! < s) j++; const f = clamp((s - S[j]!) / Math.max(S[j + 1]! - S[j]!, 1e-9), 0, 1), x = X[j]! + (X[j + 1]! - X[j]!) * f, y = Y[j]! + (Y[j + 1]! - Y[j]!) * f, tan = unit(go([k[0] * (X[j + 1]! - X[j]!), k[1] * (X[j + 1]! - X[j]!), k[2] * (X[j + 1]! - X[j]!)], Y[j + 1]! - Y[j]!, a)), c = go([x * k[0], x * k[1], x * k[2]], y, a), r = len(c);
    let no = unit(cross(b, tan)); if (i === 0 && dot(unit(cross(b, unit(a))), k) < 0) no = [-no[0], -no[1], -no[2]]; else if (dot(unit(cross(b, unit(a))), k) < 0) no = [-no[0], -no[1], -no[2]];
    at.push({ c, a: .36 * rad * 1.35 * (.16 + .84 * ease(1, .55 * h + .5, r)) + .03, no, bi: cross(tan, no), s });
  }
  const g = dice(e.seed ^ 80), K = 9, T = 26, nc = Math.trunc(many * .62), out = new Float32Array(8 * M * many), us = at.map((_, i) => i / (M - 1)), curves = (n: number, bends: number) => Array.from({ length: n }, () => { const w = wave(g, bends); return us.map(w); });
  const ck = curves(K, 6), cs = curves(K, 6), ph = Array.from({ length: K }, () => g.u() * 2 * Math.PI), rk = Array.from({ length: K }, () => g.even(.05, .24)), sag = curves(1, 3)[0]!, patch = curves(K, 6), th = Array.from({ length: T }, () => 6.28 * g.u()), rs = Array.from({ length: T }, () => Math.sqrt(g.even(.05, .85))), wv = curves(T, 5), wp = curves(T, 5);
  for (let n = 0; n < many; n++) {
    yield;
    const inner = n < nc, own = inner ? Math.floor(g.u() * (n < nc / 3 ? 3 : K)) : Math.floor(g.u() * T), w1 = wave(g, inner ? 7 : 5), w2 = wave(g, inner ? 7 : 5), w3 = wave(g, inner ? 9 : 6), loose = g.even(.012, .055), s0 = loose * g.n(), s1 = loose * g.n(), turn = 6.28 * g.u(), bright = inner ? .7 * g.n() : -.3 + .8 * g.n(), t0 = th[own % T]! + .22 * g.n(), r2 = (rs[own % T] ?? 0) + .022 * g.n();
    at.forEach((p, i) => {
      const u = us[i]!, tw = e.twist * p.s; let x: number, y: number, E: number;
      if (inner) { const an = ph[own]! + 1.7 * tw * (1 - rk[own]!), sa = 2.4 * tw + turn; x = -.42 + .1 * sag[i]! + rk[own]! * Math.cos(an) + .11 * ck[own]![i]! + s0 * Math.cos(sa) - s1 * Math.sin(sa) + .006 * w1(u); y = rk[own]! * Math.sin(an) + .11 * cs[own]![i]! + s0 * Math.sin(sa) + s1 * Math.cos(sa) + .006 * w2(u); E = 3.6 * e.core * Math.exp(patch[own]![i]! + .8 * w3(u) + bright) * (.18 + .82 * Math.exp(-(((u - .5) / .3) ** 2))); }
      else { const an = t0 + tw * (1.25 - .45 * r2 * r2) + .05 * wv[own]![i]!; x = r2 * Math.cos(an) + .008 * w1(u); y = r2 * Math.sin(an) + .008 * w2(u); E = 1.5 * .12 * Math.exp(.8 * wp[own]![i]! + bright + .35 * w3(u)); }
      const q = go(go(p.c, p.a * x, p.no), p.a * y, p.bi), r = len(q), c = dot(unit(go(q, -1, eye)), q) / r, rr = Math.max(r, 1.001), s = Math.min(1 / rr, 0.9999), s2 = s * s, cm = Math.sqrt(Math.max(1 - s2, 0)), c2 = 1 - s2, ln = 0.5 * Math.log((1 + s) / Math.max(1 - s, 1e-7)), A = cm * s2, B = s > 0.06 ? -0.125 * (1 - 3 * s2 - (c2 / s) * (1 + 3 * s2) * ln) : (2 / 3) * s2 - (4 / 15) * s2 * s2, C = 4 / 3 - cm - (1 / 3) * cm * c2, D = s > 0.06 ? 0.125 * (5 + s2 - (c2 / s) * (5 - s2) * ln) : (2 / 3) * s2, limbU = 0.58, sent = 0.375 * 6.6524587e-25 * Math.max(((1 - limbU) * C + limbU * D) - 0.5 * Math.max(1 - c * c, 0) * ((1 - limbU) * A + limbU * B), 0) * 695.7e8;
      out.set([...q, (inner ? .0085 : .0075) * Math.max(p.a, .12), r > 1.02 ? E * e.rope / p.a ** 2 * sent * 1500 / many : 0, 0, 0, 0], 8 * (n * M + i));
    });
  }
  return out;
}
export function covered(f: Pick<BodyFrame, 'order' | 'eyeKm'>, star: (s: BodyFrame['order'][number]) => boolean): boolean {
  return f.order.some((s, i) => { if (!star(s)) return false; const e = f.eyeKm[i]!, d = len(e), size = Math.asin(Math.min(1, s.radiusM / 1e3 / d));
    return f.order.some((o, j) => { if (o === s || o.albedo === undefined) return false; const q = f.eyeKm[j]!, l = len(q); return l < d && Math.acos(clamp(dot(e, q) / d / l, -1, 1)) + .998 * size < Math.asin(Math.min(1, o.radiusM / 1e3 / l)); }); });
}
