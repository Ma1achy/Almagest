/**
 * The dark growth over a star: black cells that hang over it (cloud/star-life, star-life/mat.h and infected.py `Mat`, line by line). One number field says how good a place is and what the flow has made of it; the cover asked for decides
 * how much of it shows, so a growing bloom only spreads from where it is. It has no colour: it takes the same share of every wave. Lengths in radii, the star's own axes.
 */
import { lastCell, noise3, starField, starNoise, starWall, type StarField } from '../photometric/body/star-noise';
import type { V3 } from './arc';

/** What the pattern needs of its star: the field, its seed, the size of a supergranule (radii) and the hours of its clock. */
export interface MatStar { field: StarField; seed: number; super: number; hours: number }
/** `rot`: 0 whole .. 1 foundering, holes open where the mat grew too thick to float, and run together. `days`: time of the stirring. */
export interface MatForm { seed: number; days: number; rot: number }
/** Days between the moments for which the pattern is worked out; between them it is blended. The upper deck's pattern is as much older than the lower's, so each map serves twice. */
export const KEY = 1.3;
/** How it thickens over the cut, and the depth of a full mat; how high its two decks hang, how old the upper one's pattern is beside the lower (days), and its share of the depth. */
export const MAT = { soft: .42, foundering: .30, thick: 2.6, decks: [1.004, 1.010] as const, later: KEY, upper: .4, thin: .22, stir: .10, seed: 5 } as const;

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => { const l = 1 / Math.sqrt(dot(a, a)); return [a[0] * l, a[1] * l, a[2] * l]; };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }, bell = (x: number) => Math.exp(-x * x);
function fbm(x: number, y: number, z: number, s: number, octaves: number, gain: number): number { let a = 1, t = 0, n = 0; for (let o = 0; o < octaves; o++) { t += a * starNoise(x, y, z, s + 101 * o); n += a * a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; z = z * 2.03 + 9.7; a *= gain; } return t / Math.sqrt(n); }

/** Stream function of the large slow flow over the surface: giant cells, eddies thrown off the active belts, supergranules at the small end. */
const psi = (x: number, y: number, z: number, s: number, t: number): number => {
  x += .31 * t * .010; y += .17 * t * .010; z -= .23 * t * .010;
  return .30 * starNoise(x * 2.6, y * 2.6, z * 2.6, s) + .095 * starNoise(x * 6.3, y * 6.3, z * 6.3 + t * .021, s + 1) + .018 * starNoise(x * 15 + t * .05, y * 15, z * 15, s + 2);
};
const STEP = .004;
/** One step back along the flow, `dt` turns, from the place n; the flow is read at `at`. The equator runs ahead of the poles, as on the Sun. */
function back(n: V3, at: V3, s: number, t: number, dt: number): V3 {
  // East and north.
  const [x, y, z] = at, level = Math.abs(z) < .9; let ax = level ? -y : 0, ay = level ? x : -z, az = level ? 0 : y; const l = 1 / Math.sqrt(ax * ax + ay * ay + az * az); ax *= l; ay *= l; az *= l;
  const bx = y * az - z * ay, by = z * ax - x * az, bz = x * ay - y * ax, c = psi(x, y, z, s, t), k = 1 / Math.sqrt(1 + STEP * STEP);
  const px = (psi((x + ax * STEP) * k, (y + ay * STEP) * k, (z + az * STEP) * k, s, t) - c) / STEP, py = (psi((x + bx * STEP) * k, (y + by * STEP) * k, (z + bz * STEP) * k, s, t) - c) / STEP;
  const e = -dt * (py + .55 * (z * z - .22) * Math.sqrt(Math.max(1 - z * z, 0))), f = dt * px;
  return unit([n[0] + ax * e + bx * f, n[1] + ay * e + by * f, n[2] + az * e + bz * f]);
}
/** The field at a place; `foot`: what a reader sees at once, radii: finer things are left out. */
export function matField(S: MatStar, M: MatForm, n: V3, foot: number): number {
  // What is here now was drawn out from there. Stirring makes long threads and curls out of round patches, as it does with algae.
  let p = n; const N = 26, dt = MAT.stir / N; for (let i = 0; i < N; i++) { const t = M.days - i * dt * 6; p = back(p, back(p, p, M.seed, t, .5 * dt), M.seed, t, dt); }
  let f = .74 * fbm(p[0] * 2.3, p[1] * 2.3, p[2] * 2.3, M.seed + 11, 3, .62) + .46 * fbm(p[0] * 9, p[1] * 9, p[2] * 9, M.seed + 14, 3, .66); const k = S.super;
  if (foot < .3 * k) f += .15 * fbm(p[0] * 46, p[1] * 46, p[2] * 46, M.seed + 17, 3, .7) * smooth(.3 * k, .1 * k, foot);
  // Gathered where the surface flow meets: the edges of supergranules.
  const q: V3 = [n[0] / k, n[1] / k, n[2] / k], w = noise3(q, 1.3, S.seed + 21); f += .20 * (bell(Math.max(starWall((q[0] + w[0] * .22) * .8, (q[1] + w[1] * .22) * .8, (q[2] + w[2] * .22) * .8, S.seed + 23, S.hours / 30), 0) / .34) - .35) * smooth(1.2 * k, .4 * k, foot);
  // Loaded cells are charged and hang where the field runs level; where it stands upright they slide out along it, and over dark spots there is too little light to float on.
  const b = starField(S.field, n), bz = dot(b, n), bt = Math.hypot(b[0] - n[0] * bz, b[1] - n[1] * bz, b[2] - n[2] * bz), a = Math.abs(bz); f += .30 * smooth(12, 90, bt) * bt / (bt + 1.5 * a + 1) - 1.5 * smooth(120, 700, a);
  if (M.rot > 0) {
    // What sank leaves a gap with a raised, crowded rim.
    const r = noise3(p, 21, M.seed + 31), h: V3 = [p[0] + r[0] * .018, p[1] + r[1] * .018, p[2] + r[2] * .018]; starWall(h[0] * 13, h[1] * 13, h[2] * 13, M.seed + 32, 0); const { d: d1, id: i1 } = lastCell; starWall(h[0] * 34, h[1] * 34, h[2] * 34, M.seed + 33, 0); const { d: d2, id: i2 } = lastCell, r1 = .50 * i1 * M.rot, r2 = .62 * i2 * M.rot;
    f += M.rot * (i1 > .25 ? .32 * bell((d1 - r1 - .07) / .06) : 0) - M.rot * 1.7 * Math.max(i1 > .25 ? smooth(r1 + .10, r1 - .06, d1) : 0, i2 > .4 ? .85 * smooth(r2 + .12, r2 - .08, d2) : 0);
  }
  return f - .10 * fbm(n[0] * 5, n[1] * 5, n[2] * 5, M.seed + 19, 2, .6);
}
/** The field with the small eddies one sees from close by (life.cpp `mat_patch`, near.h `small_flow`); twin of mat-near-bake.wgsl. `swirl`: time of the eddies, 0 as the study had it. */
export function matNearField(S: MatStar, M: MatForm, n: V3, foot: number, mm: number, swirl = 0): number {
  const k = 1 / (1.6 * S.super), s = M.seed + 40, e = .012 / k, psi2 = (p: V3) => { const x = p[0] * k + .3 * swirl, y = p[1] * k - .2 * swirl, z = p[2] * k + .5 * swirl; return .55 * starNoise(x, y, z, s) + .105 * starNoise(x * 2.7, y * 2.7, z * 2.7, s + 1) + .018 * starNoise(x * 7.1, y * 7.1, z * 7.1, s + 2) + .0030 * starNoise(x * 17, y * 17, z * 17, s + 3); }; let p = n;
  for (let i = 0; i < 24; i++) { const a = unit(Math.abs(p[2]) < .9 ? [-p[1], p[0], 0] : [0, -p[2], p[1]]), b: V3 = [p[1] * a[2] - p[2] * a[1], p[2] * a[0] - p[0] * a[2], p[0] * a[1] - p[1] * a[0]], c = psi2(p), at = (v: V3) => (psi2(unit([p[0] + v[0] * e, p[1] + v[1] * e, p[2] + v[2] * e])) - c) / (e * k), u = at(b), w = at(a), h = .62 / k / 24; p = unit([0, 1, 2].map(j => p[j]! - h * (a[j]! * u - b[j]! * w)) as V3); }
  return matField(S, M, p, foot) + .20 * fbm(p[0] * mm * .30, p[1] * mm * .30, p[2] * mm * .30, M.seed + 60, 4, .68) + .05 * fbm(n[0] * mm * 1.7, n[1] * mm * 1.7, n[2] * mm * 1.7, M.seed + 65, 3, .7);
}
/** Depth where the field passes the cut: dense threads, and a thin veil of scattered cells that reaches well beyond them. Twin of `mat_depth` in body/mat.wgsl: the two must stay equal, or the cover is off. */
export const matDepth = (f: number, cut: number, soft: number): number => { const x = Math.max((f - cut) / soft, 0) ** 2 * .55, v = Math.max((f - cut) / soft + .9, 0) ** 2; return MAT.thick * (x / (1 + x) + .055 * v / (1 + v)); };

/** Even places over the whole star (infected.py `ball`). */
export const evenly = (n: number): V3[] => Array.from({ length: n }, (_, i) => { const z = 1 - 2 * (i + .5) / n, a = Math.PI * (1 + Math.sqrt(5)) * (i + .5), s = Math.sqrt(1 - z * z); return [s * Math.cos(a), s * Math.sin(a), z]; });
export const PLACES_TRIED = 40000;
/** The field over the whole star, for the cut. */
export const matSample = (S: MatStar, M: MatForm, from = 0, to = PLACES_TRIED, n = PLACES_TRIED): Float32Array<ArrayBuffer> => Float32Array.from(evenly(n).slice(from, to), p => matField(S, M, p, .02));
/** The cut at which the mean cover over the whole star is the record's number, from counts of the field (mat-bake.wgsl, `sieve`): 4096 steps from -5 to 5. */
export function cutOf(counts: ArrayLike<number>, cover: number, soft: number): number {
  if (cover <= 0) return 9e9; let all = 0, lo = 4096, hi = 0; for (let i = 0; i < 4096; i++) if (counts[i]) { all += counts[i]!; lo = Math.min(lo, i); hi = i; }
  const at = (i: number) => (i + .5) / 409.6 - 5; let a = at(lo) - 3, b = at(hi);
  for (let k = 0; k < 40; k++) { const mid = (a + b) / 2; let c = 0; for (let i = lo; i <= hi; i++) if (counts[i]) c += counts[i]! * (1 - Math.exp(-matDepth(at(i), mid, soft))); if (c / all > cover) a = mid; else b = mid; }
  return (a + b) / 2;
}
/** Mean of the field, from its counts. */
export const meanOf = (counts: ArrayLike<number>): number => { let n = 0, s = 0; for (let i = 0; i < 4096; i++) { n += counts[i]!; s += counts[i]! * ((i + .5) / 409.6 - 5); } return n ? s / n : 0; };
/** Between two keys the blended field is flatter than either (they agree by .85): cut and softness for it, so that cover and edges stay what they are at the keys. `share`: of the way from one to the other. */
export function between(cut: number, soft: number, mean: number, share: number): { cut: number; soft: number } { const flat = Math.sqrt(1 - 2 * share * (1 - share) * (1 - .85)); return { cut: mean + (cut - mean) * flat, soft: soft * flat }; }
/** The same from a list of the field, as the study had it. */
export function cutFor(sample: ArrayLike<number>, cover: number, soft: number): number {
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < sample.length; i++) { lo = Math.min(lo, sample[i]!); hi = Math.max(hi, sample[i]!); } if (cover <= 0) return 9e9; lo -= 3;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; let c = 0; for (let i = 0; i < sample.length; i++) c += 1 - Math.exp(-matDepth(sample[i]!, mid, soft)); if (c / sample.length > cover) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
