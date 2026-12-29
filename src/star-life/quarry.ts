/**
 * The quarried world: Astrophage hanging in the upper cloud of a planet of carbon dioxide (quarry.cpp, quarry.py of the first pass, line by line). How many cells stand over a place follows from where they come down, under the star, and from the
 * wind that carries them on: once round in 4.4 days, the middle latitudes faster, a slow drift to the poles. How deep the crowd is over the whole ball follows from the record of the infection.
 * Its map is made in a worker; held to the old program by tests/unit/star-life-quarry.test.ts.
 */
import { cross, unit, type V3 } from './cell/shell';
import type { Infection } from './old/rules';
import { DAY } from './old/cell';

/** Turns of the air a day at the equator, how much faster the middle latitudes go, drift to the poles (radians a day), days a cell stays, half the width of the landing place (radians), wander after a day. */
export const WIND = { spin: 1 / 4.4, shear: .35, pole: .11, days: 9, spot: .24, blur: .085, seed: 4 } as const;
/** Moments of arrival that are followed. */
export const AGES = 72;
/** Shadow of a cell, m2; radius of the first pass's world, m. */
const SHADOW = Math.PI * 25e-12, WORLD_M = 6.052e6;
/** Square root of what the clean cloud keeps from each scattering, red to blue: it comes out near .85, .78, .60, yellow-white as Venus. */
export const CLEAN: V3 = [.035, .060, .125];
/** Optical depth of cloud that the cells are stirred through, and the thin haze over it. */
export const STIRRED = 4, VEIL = .035;
/** Where the study's cells came down, fixed to the star, for a sun at the study's side. */
export const LAND: V3 = [-.60, -.76, .02], SUN: V3 = [-.72, -.60, .16];

/** The first pass read its noise from one tile that repeats, 128 places a side over 16 lengths, evenly between places: one octave, and three laid together. Its softness is part of the look, so it is kept. */
const SIDE = 128;
let tiles: readonly [Float32Array, Float32Array] | null = null;
export function noiseTiles(): readonly [Float32Array, Float32Array] {
  if (tiles) return tiles;
  const m = Math.imul, hash = (i: number, j: number, k: number, s: number) => { let h = m(i, 0x8da6b343) ^ m(j, 0xd8163841) ^ m(k, 0xcb1ab31f) ^ m(s, 0x9e3779b1); h ^= h >>> 15; h = m(h, 0x2c1b3c6d); h ^= h >>> 12; h = m(h, 0x297a2d39); return (h ^ h >>> 15) >>> 0; }, ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), mix = (a: number, b: number, t: number) => a + (b - a) * t;
  // Corners' slopes once: 16, 32 and 64 to a side, not two million times over.
  const per = (seed: number, P: number) => {
    const g = new Float32Array(3 * P ** 3); for (let k = 0; k < P; k++) for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const h = hash(i, j, k, seed); g.set([(h & 1023) * 2 / 1023 - 1, (h >>> 10 & 1023) * 2 / 1023 - 1, (h >>> 20 & 1023) * 2 / 1023 - 1], 3 * ((k * P + j) * P + i)); }
    const k = P / SIDE, M = P - 1, corner = (i: number, j: number, l: number, x: number, y: number, z: number) => { const o = 3 * (((l & M) * P + (j & M)) * P + (i & M)); return g[o]! * x + g[o + 1]! * y + g[o + 2]! * z; };
    return (a: number, b: number, c: number) => { const X = a * k, Y = b * k, Z = c * k, i = Math.floor(X), j = Math.floor(Y), l = Math.floor(Z), x = X - i, y = Y - j, z = Z - l, u = ease(x), v = ease(y), face = (n: number) => mix(mix(corner(i, j, l + n, x, y, z - n), corner(i + 1, j, l + n, x - 1, y, z - n), u), mix(corner(i, j + 1, l + n, x, y - 1, z - n), corner(i + 1, j + 1, l + n, x - 1, y - 1, z - n), u), v); return 5.2 * mix(face(0), face(1), ease(z)); };
  };
  const one = per(1, 16), two = per(2, 16), three = per(3, 32), four = per(4, 64), A = new Float32Array(SIDE ** 3), B = new Float32Array(SIDE ** 3), whole = Math.sqrt(1 + .36 + .1296); let o = 0;
  for (let k = 0; k < SIDE; k++) for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++, o++) { A[o] = one(i, j, k); B[o] = (two(i, j, k) + .6 * three(i, j, k) + .36 * four(i, j, k)) / whole; }
  return tiles = [A, B];
}
/** The same for the card: two half floats a place. */
export function tilesAsHalves(): { tile: Uint16Array<ArrayBuffer> } {
  const [A, B] = noiseTiles(), tile = new Uint16Array(2 * SIDE ** 3), f = new Float32Array(1), u = new Uint32Array(f.buffer);
  // Between 2^-14 and 8 there is nothing else than ordinary numbers; what is smaller counts as nought.
  const half = (x: number) => { f[0] = x; const w = u[0]!, e = (w >>> 23 & 255) - 112; return w >>> 16 & 0x8000 | (e <= 0 ? 0 : Math.min(0x7bff, (e << 10) + ((w & 0x7fffff) + 0x1000 >>> 13))); };
  for (let i = 0; i < A.length; i++) { tile[2 * i] = half(A[i]!); tile[2 * i + 1] = half(B[i]!); }
  return { tile };
}
function read(T: Float32Array, x: number, y: number, z: number, s: number): number {
  let h = Math.imul(s, 0x9e3779b1) >>> 0; h ^= h >>> 15; x = x * 8 + (h & 127); y = y * 8 + (h >>> 7 & 127); z = z * 8 + (h >>> 14 & 127);
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, i0 = i & 127, i1 = i + 1 & 127, j0 = (j & 127) << 7, j1 = (j + 1 & 127) << 7, k0 = (k & 127) << 14, k1 = (k + 1 & 127) << 14, line = (o: number) => { const p = T[o + i0]!; return p + (T[o + i1]! - p) * a; };
  const p = line(k0 + j0), q = line(k0 + j1), r = line(k1 + j0), t = line(k1 + j1), lo = p + (q - p) * b, hi = r + (t - r) * b; return lo + (hi - lo) * c;
}
const three = (T: Float32Array, x: number, y: number, z: number, s: number): V3 => [read(T, x, y, z, s), read(T, x + 31.7, y + 5.1, z, s + 7), read(T, x, y + 47.3, z + 11.9, s + 13)];
/** Cells over a place before the mean over the ball is taken out. `t`: days of the clock. */
export function crowdAt(p: V3, land: V3, t: number, W: typeof WIND = WIND): number {
  const [A, B] = noiseTiles(), q0 = unit(p), a = unit(land), c = three(A, q0[0] * 19, q0[1] * 19, q0[2] * 19, W.seed + 3), clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x)); let s = 0;
  for (let k = 0; k < AGES; k++) {
    const age = (k + .5) / AGES * W.days, w = W.blur * Math.sqrt(age), n1 = three(A, q0[0] * 1.9, q0[1] * 1.9, q0[2] * 1.9 + age * .13, W.seed + 1), n2 = three(A, q0[0] * 6, q0[1] * 6 + age * .3, q0[2] * 6, W.seed + 2), q = unit([0, 1, 2].map(i => q0[i]! + n1[i]! * w * .55 + n2[i]! * w * .16 + c[i]! * w * .045));
    const la = Math.asin(clamp(q[2], -1, 1)), lb = 2 * Math.atan(Math.tan(clamp(la, -1.5, 1.5) * .5) * Math.exp(-W.pole * age)), lo = Math.atan2(q[1], q[0]) - W.spin * (1 + W.shear * Math.sin(1.4 * la) ** 2) * 2 * Math.PI * age, b: V3 = [Math.cos(lb) * Math.cos(lo), Math.cos(lb) * Math.sin(lo), Math.sin(lb)], d = Math.acos(clamp(b[0] * a[0] + b[1] * a[1] + b[2] * a[2], -1, 1));
    if (d > 3.2 * W.spot) continue;
    const grow = (Math.cos(la) / Math.max(Math.cos(lb), .05)) ** 2, puff = Math.exp(1.5 * read(B, b[0] * 6 + (t - age) * 1.7, b[1] * 6, b[2] * 15, W.seed + 9)) * (.10 + 2.2 * Math.max(0, .25 + .6 * read(A, (t - age) * 2.3, .3, .7, W.seed + 12)) ** 2), tear = Math.exp(.6 * read(B, q0[0] * 14 + b[0] * 9, q0[1] * 14 + b[1] * 9, q0[2] * 2.5 * 14 + b[2] * 9, W.seed + 15));
    s += Math.exp(-.5 * (d / W.spot) ** 2) * puff * tear / Math.max(grow, .15);
  }
  return s / AGES;
}
/** Mean depth of the crowd over the ball. */
export const crowdDepth = (i: Pick<Infection, 'arc'>, radiusM = WORLD_M): number => i.arc.out * WIND.days * DAY * SHADOW / (4 * Math.PI * radiusM ** 2);
/** Light sent back by a deep cloud with black cells stirred into its top (Hapke's form for a deep medium), over that of a white card that faces the sun; `lit`: the sun's height with the soft edge of day. */
export function cloudLight(mu: number, lit: number, tau: number): V3 {
  return CLEAN.map(g0 => { const w = (1 - g0 * g0) / (1 + (1 - g0 * g0) * tau / STIRRED), g = Math.sqrt(Math.max(1 - w, 0)), m = Math.max(mu, .02), m0 = Math.max(lit, 0), H = (x: number) => (1 + 2 * x) / (1 + 2 * x * g), v = 1 - Math.exp(-VEIL / m); return 4 * (w / 4 * m0 / (m0 + m) * H(m) * H(m0) * (1 - v * .8) + v * .13 * Math.sqrt(m0)); }) as V3;
}
/** Warmth of the clean cloud's top by latitude, K, and of the crowd (rules.ts, CELL.T). */
export const cloudK = (z: number): number => 235 - 12 * Math.abs(z) ** 4;

/** Places a side of each of the six faces of the map, steps of even angle, edges shared; how long one map holds, days of the clock. */
export const MAP = 256, KEEPS = .1;
export const wayOf = (face: number, a: number, b: number): V3 => { const s = face & 1 ? -1 : 1, u = Math.tan(a * Math.PI / 4), v = Math.tan(b * Math.PI / 4); return unit(face < 2 ? [s, u, v] : face < 4 ? [u, s, v] : [u, v, s]); };
/** One face of a map: cells over each place over the ball's mean, `key` maps on from the study's moment. */
export function crowdFace({ key, face, n = MAP }: { key: number; face: number; n?: number }): { map: Float32Array<ArrayBuffer> } {
  const map = new Float32Array(n * n), t = key * KEEPS, N = 4000; let mean = 0; for (let i = 0; i < N; i++) { const z = 1 - 2 * (i + .5) / N, a = Math.PI * (1 + Math.sqrt(5)) * (i + .5), r = Math.sqrt(1 - z * z); mean += crowdAt([r * Math.cos(a), r * Math.sin(a), z], LAND, t) / N; }
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++) map[o++] = crowdAt(wayOf(face, i * 2 / (n - 1) - 1, j * 2 / (n - 1) - 1), LAND, t) / mean;
  return { map };
}
/** The study's axes for a world, as rows on the axes that `toStar` is told on (right-handed): the star stands where the study had it, the pole as near the third axis as that allows. */
export function axesFor(toStar: V3): [V3, V3, V3] {
  const three = (d: V3): [V3, V3, V3] => { const a = unit(d), c = unit([-a[2] * a[0], -a[2] * a[1], 1 - a[2] * a[2]]); return [a, cross(c, a), c]; }, own = three(SUN), there = three(toStar);
  return [0, 1, 2].map(i => [0, 1, 2].map(k => own.reduce((s, o, m) => s + o[i]! * there[m]![k]!, 0))) as unknown as [V3, V3, V3];
}
/** What the clean cloud keeps, its square root, at a wavelength, um. */
export function cleanAt(um: number): number { const L = [.465, .55, .61], C = [CLEAN[2], CLEAN[1], CLEAN[0]]; if (um <= L[0]!) return Math.min(.3, C[0]! * Math.exp((L[0]! - um) * 8.6)); for (let i = 1; i < 3; i++) if (um <= L[i]!) return C[i - 1]! * (C[i]! / C[i - 1]!) ** ((um - L[i - 1]!) / (L[i]! - L[i - 1]!)); return CLEAN[0]; }
