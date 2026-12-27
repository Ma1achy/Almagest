/**
 * What does not change while one looks at a star that feeds another: the relief, spots and pull on its skin, and the heat the disc and its middle send it past the disc's own gas, whose shadow with its soft edge comes out by itself.
 * Two maps made once in a worker. Line by line from cloud/compact-look-4 (stars-look/donor.h, spots.h; compact-look/feed2.py `_heat`, feed2.cpp `shadow`).
 */
import { Chance } from '../../../universe/systems/chance';
import { gradient, innerPoint, potential, type V3 } from '../../../universe/systems/orbits/roche';
import { starNoise } from '../noise';
import { spotSet, type Draw } from '../../../makers/field/star/sun-groups';

export const SKIN = { rows: 512, cells: 1024 } as const, WARM = { rows: 128, cells: 256 } as const;
/** The disc as the shader's fd_shape needs it. */
export interface DiscShape { rd: number; hr: number; tau: number; shock: number; bulge: number; phi: number; warp: number; warpAt: number; soft: boolean; wave: boolean }
export interface StarAsk { q: number; /** K */ kelvin: number; seed: number; /** share under spots */ cover: number; spot: number; disc: DiscShape | null; /** erg/s of the point in the middle, and of the disc and its innermost ring; both as heat of the star's skin in K^4 at a distance of 1 with the light square to it */ point: number; ring: number }
export interface StarMaps { skin: Float32Array; warm: Float32Array }
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = (a: number) => a - 2 * Math.PI * Math.floor(a / (2 * Math.PI) + .5);
const fbm = (x: number, y: number, z: number, s: number, oct: number, gain: number) => { let a = 1, t = 0, n = 0; for (let o = 0; o < oct; o++) { t += a * starNoise(x, y, z, s + 101 * o); n += a * a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; z = z * 2.03 + 9.7; a *= gain; } return t / Math.sqrt(n); };
/** Twin of fd_shape: height of the middle and half thickness. */
export function discShape(p: DiscShape, r: number, ph: number): [z0: number, H: number] {
  const x = r / p.rd, H = p.hr * r * Math.pow(x, .125), cs = Math.cos(ph), sn = Math.sin(ph), v = 2 * (ph - .9 + 3.1 * Math.log(x) + (p.wave ? .11 : .3) * starNoise(3.1 * cs, 3.1 * sn, 5 * x, 301)) / (2 * Math.PI), u = v - Math.floor(v);
  const sh = p.wave ? p.shock * smooth(.1, .55, x) * smooth(1.12, .85, x) * 1.35 * smooth(0, .2, u) * Math.exp(-Math.max(u - .1, 0) / .24) * (1 + .22 * starNoise(1.5 * cs, 1.5 * sn, 3 * x, 302)) : p.shock * smooth(.16, .8, x) * (Math.exp(-u / .16) * smooth(0, .07, u) + .1 * Math.exp(-(1 - u) / .03));
  const d = wrap(ph - p.phi), g = p.bulge * .75 * Math.exp(-((d / (d > 0 ? 1.25 : .55)) ** 2)) * smooth(.6, .97, x), m = p.bulge * .35 * Math.exp(-((wrap(d - 3.3) / .7) ** 2)) * smooth(.7, 1, x);
  return [r * p.warp * Math.pow(x, 1.5) * Math.sin(ph - p.warpAt), Math.max(H * (1 + (p.wave ? .16 : .45) * sh + g + m) * Math.sqrt(Math.max(1 - smooth(.9, 1.15, x) * (p.soft ? .75 : 1), .06)), 2e-7)];
}
/** Distance from the star's middle to its skin in a direction. */
export function skinRadius(q: number, xl: number, pot0: number, n: V3): number { let lo = 1e-3, hi = 1 - xl; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2, x = 1 + n[0] * m; if (x > xl && potential(x, n[1] * m, n[2] * m, q) < pot0) lo = m; else hi = m; } return lo; }
/** Potential of its skin: a hair inside the lobe. */
export const skinPotential = (q: number, xl = innerPoint(q)) => potential(xl, 0, 0, q) - 2e-3;
/** Directions as the heat's map has them: rows even in z, longitude from -pi. */
const toward = (j: number, i: number): V3 => { const z = (j + .5) / WARM.rows * 2 - 1, f = ((i + .5) / WARM.cells - .5) * 2 * Math.PI, s = Math.sqrt(1 - z * z); return [s * Math.cos(f), s * Math.sin(f), z]; };
/** Mean pull over the skin, as the study takes it: over 64 rows. */
export function meanPull(q: number): number { const xl = innerPoint(q), p0 = skinPotential(q, xl); let a = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 128; i++) { const z = (j + .5) / 32 - 1, f = ((i + .5) / 128 - .5) * 2 * Math.PI, s = Math.sqrt(1 - z * z), n: V3 = [s * Math.cos(f), s * Math.sin(f), z], r = skinRadius(q, xl, p0, n); a += Math.hypot(...gradient(1 + n[0] * r, n[1] * r, n[2] * r, q)); } return a / 8192; }

/** Cells round their sites: distance to the wall and the cell's own number, as sn_cells at a standing clock. */
const hash = (i: number, j: number, k: number, s: number) => { let h = Math.imul(i, 0x8da6b343) ^ Math.imul(j, 0xd8163841) ^ Math.imul(k, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); return (h ^ h >>> 15) >>> 0; }, share = (h: number) => (h >>> 8) / 16777216;
function cells(x: number, y: number, z: number, s: number): [wall: number, own: number] {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = 9, b = 9, own = 0;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
    const age = share(hash(X + i, Y + j, Z + k, s)), h = hash(X + i, Y + j, Z + k, s + 31), h2 = (Math.imul(h, 0x9e3779b1) ^ h >>> 13) >>> 0;
    const d = Math.hypot(X + i + share(h) - x, Y + j + share(Math.imul(h, 0x2c1b3c6d) >>> 0) - y, Z + k + share(Math.imul(h2, 0x297a2d39) >>> 0) - z) - .42 * Math.max(Math.sin(Math.PI * age), 0) ** .6 * (.45 + .75 * share(h2)) + .3;
    if (d < a) { b = a; a = d; own = share(Math.imul(h2, 0x8da6b343) >>> 0); } else if (d < b) b = d;
  }
  return [b - a, own];
}
/** Umbra and penumbra over the quiet heat: the difference grows with heat (Berdyugina 2005, from the study's memory). */
const contrast = (T: number): [number, number] => { const at = [2800, 3500, 4300, 5000, 5800, 6500], d = [250, 480, 950, 1400, 1700, 1900]; let i = 0; while (i < 4 && T > at[i + 1]!) i++; const v = d[i]! + (d[i + 1]! - d[i]!) * clamp((T - at[i]!) / (at[i + 1]! - at[i]!), 0, 1); return [1 - v / T, 1 - .26 * v / T]; };
/** Flux over the mean (its root), mottle of the heat taken in, share of spots: a byte each, 102, 102 and 255 to one. */
export function skinMap(r: StarAsk, rows: number = SKIN.rows, wide: number = SKIN.cells): Float32Array {
  const { q, seed } = r, xl = innerPoint(q), p0 = skinPotential(q, xl), pull = meanPull(q), chance = (...a: number[]): Draw => { const c = new Chance((seed ^ Math.imul(a[0]!, 0x9e3779b1)) >>> 0, (Math.imul((a[1] ?? 0) + 1, 0x85ebca6b) ^ Math.imul((a[2] ?? 0) + 1, 0xc2b2ae35)) >>> 0); let k = 0; return { u: () => c.u(1, k++), n: () => c.n(2, k++) }; };
  const { poles } = r.cover > 0 ? spotSet({ cover: r.cover, belts: [10, 50], polar: .16, size: r.spot, facing: Math.PI }, 0, Math.PI + .5, chance) : { poles: [] }, count = poles.length, px = Float64Array.from(poles, p => p.at[0]), py = Float64Array.from(poles, p => p.at[1]), pz = Float64Array.from(poles, p => p.at[2]), pq = Float64Array.from(poles, p => p.strength);
  const [tu, tp] = contrast(r.kelvin), width = .022 * r.spot, k = 1 / (12 * width), out = new Float32Array(rows * wide), far = 1 - smooth(2.4 * width, width, Math.PI / rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < wide; i++) {
    const la = ((j + .5) / rows - .5) * Math.PI, lo = ((i + .5) / wide - .5) * 2 * Math.PI, x = Math.cos(la) * Math.cos(lo), y = Math.cos(la) * Math.sin(lo), z = Math.sin(la), R = skinRadius(q, xl, p0, [x, y, z]), grav = Math.hypot(...gradient(1 + x * R, y * R, z * R, q)) / pull;
    const s1 = seed + 1, wx = starNoise(x * 14, y * 14, z * 14, s1) * .3, wy = starNoise(x * 14 + 31.7, y * 14 + 5.1, z * 14, s1 + 7) * .3, wz = starNoise(x * 14, y * 14 + 47.3, z * 14 + 11.9, s1 + 13) * .3, [wall, own] = cells(x * 26 + wx, y * 26 + wy, z * 26 + wz, seed + 2);
    const gr = (1 - Math.exp(-((Math.max(wall, 0) / .62) ** 2))) * (.55 + .8 * own) - .5 + .22 * starNoise(x * 41, y * 41, z * 41, seed + 4), tb = fbm(x * 7, y * 7, z * 7, seed + 3, 4, .6); let F = Math.pow(grav, .32) * (1 + .2 * gr + .07 * tb), dark = 0, up = 0;
    for (let n = 0; n < count; n++) { const a = x - px[n]!, b = y - py[n]!, c = z - pz[n]!, d = a * a + b * b + c * c; up += pq[n]! * (a * x + b * y + c * z) / (d * Math.sqrt(d)); }
    const ab = Math.abs(up);
    if (ab > .012) {
      const lump = fbm(x * k, y * k, z * k, seed + 31, 4, .6); let T4 = 1, pen = 0, plage = smooth(.012, .1, ab) * clamp(.45 + .55 * lump, 0, 1);
      // Threads finer than a cell of the map leave a soft edge (spots.h): the way there with `seen` 0 for most of it.
      if (ab > .1) { pen = smooth(.17 - .08 * far, .27 + .16 * far, ab * (1 + .18 * lump)); const um = smooth(.54 - .14 * far, .72 + .1 * far, ab * (1 + .15 * lump * (1 - .85 * far))); T4 = (1 + (tp ** 4 - 1) * pen) * (1 - um) + Math.max(tu ** 4 * (1 + .2 * lump * (1 - far)), .02) * um; dark = Math.max(pen, um); }
      plage *= 1 - pen; F *= T4 * (1 + .05 * plage);
    }
    const byte = (v: number, one: number) => Math.min(255, Math.max(0, Math.round(v * one)));
    out[j * wide + i] = byte(Math.sqrt(Math.max(F, 0)), 102) + 256 * byte(1 + .35 * tb + .3 * gr, 102) + 65536 * byte(dark, 255);
  }
  return out;
}
/** Heat that arrives, K^4. Along rays from 24 places over and under the disc's middle through its gas; a flat disc shines as the cosine from its axis, with .3 for the hot inner edge. Flows on the skin carry some of it over the edge of the lit side. */
export function warmMap(r: StarAsk, rows: number = WARM.rows, wide: number = WARM.cells): Float32Array {
  const { q, disc } = r, xl = innerPoint(q), p0 = skinPotential(q, xl), fx = new Float64Array(rows * wide), NR = 160, NP = 256, from = Math.log(.004), to = Math.log(disc ? 1.3 * disc.rd : 1), z0 = new Float32Array(NR * NP), HH = new Float32Array(NR * NP);
  if (disc) for (let a = 0; a < NR; a++) for (let b = 0; b < NP; b++) { const [z, H] = discShape(disc, Math.exp(from + (to - from) * a / (NR - 1)), 2 * Math.PI * b / NP - Math.PI); z0[a * NP + b] = z; HH[a * NP + b] = H; }
  const src: V3[] = [], tall = disc?.hr ?? .02; for (const [x, y] of [[0, 0], [.5, .3], [-.4, .5], [.1, -.6]] as const) for (const z of [-1.5, -.8, -.3, .3, .8, 1.5]) src.push([x * .1, y * .1, z * tall]);
  for (let j = 0; j < rows; j++) for (let i = 0; i < wide; i++) {
    const n: V3 = rows === WARM.rows ? toward(j, i) : (() => { const z = (j + .5) / rows * 2 - 1, f = ((i + .5) / wide - .5) * 2 * Math.PI, s = Math.sqrt(1 - z * z); return [s * Math.cos(f), s * Math.sin(f), z]; })(), R = skinRadius(q, xl, p0, n), p: V3 = [1 + n[0] * R, n[1] * R, n[2] * R], g = gradient(...p, q), l = Math.hypot(...p), mu = -(p[0] * g[0] + p[1] * g[1] + p[2] * g[2]) / l / Math.hypot(...g);
    if (mu <= 0) continue;
    let seen = 1;
    if (disc && disc.tau > 0) {
      seen = 0;
      for (const a of src) {
        const d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]] as const, L = Math.hypot(...d); let tau = 0;
        for (let k = 0; k < 72 && tau < 50; k++) {
          const u = (k + .5) / 72, f = Math.pow(u, 1.3), x = a[0] + d[0] * f, y = a[1] + d[1] * f, rr = Math.sqrt(x * x + y * y); if (rr > 1.25 * disc.rd || rr < .004) continue;
          const A = clamp((Math.log(rr) - from) / (to - from) * (NR - 1), 0, NR - 1.001), B = ((Math.atan2(y, x) + Math.PI) / (2 * Math.PI) * NP) % NP, ia = Math.floor(A), ib = Math.floor(B), fa = A - ia, fb = B - ib, i2 = (ib + 1) % NP, read = (m: Float32Array) => (m[ia * NP + ib]! * (1 - fb) + m[ia * NP + i2]! * fb) * (1 - fa) + (m[(ia + 1) * NP + ib]! * (1 - fb) + m[(ia + 1) * NP + i2]! * fb) * fa, H = read(HH), z = (a[2] + d[2] * f - read(z0)) / H;
          tau += L * 1.3 * Math.pow(u, .3) / 72 * 2 * disc.tau / (2.5066 * H) * Math.exp(-.5 * z * z) * (1 - smooth(.86, 1.14, rr / disc.rd));
        }
        seen += Math.exp(-Math.min(tau, 50));
      }
      seen = Math.min(2 * seen / src.length, 1);
    }
    fx[j * wide + i] = (r.point + r.ring * (2 * Math.abs(p[2]) / l + .3)) * mu * seen / (l * l);
  }
  const blur = (s: number) => { const w: number[] = [], m = Math.ceil(4 * s); for (let k = -m; k <= m; k++) w.push(Math.exp(-.5 * (k / s) ** 2)); const all = w.reduce((a, b) => a + b, 0), a = new Float64Array(fx.length), b = new Float64Array(fx.length); for (let j = 0; j < rows; j++) for (let i = 0; i < wide; i++) { let t = 0; for (let k = -m; k <= m; k++) t += w[k + m]! * fx[j * wide + ((i + k) % wide + wide) % wide]!; a[j * wide + i] = t / all; } for (let j = 0; j < rows; j++) for (let i = 0; i < wide; i++) { let t = 0; for (let k = -m; k <= m; k++) t += w[k + m]! * a[clamp(j + k, 0, rows - 1) * wide + i]!; b[j * wide + i] = t / all; } return b; };
  const s = rows / WARM.rows, a = blur(2.5 * s), b = blur(8 * s), c = blur(22 * s); return Float32Array.from(fx, (_, i) => .8 * a[i]! + .14 * b[i]! + .06 * c[i]!);
}
export const makeStar = (r: StarAsk): StarMaps => ({ skin: skinMap(r), warm: warmMap(r) });
