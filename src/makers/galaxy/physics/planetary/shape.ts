/**
 * One planetary nebula: gas on a star-centred grid and the light it gives, and the globules too small for that grid.
 * The gas is the twin of tools/planetary/pn.cpp (same hash, noise, draws and formulas; tests/unit/makers/galaxy/physics/planetary/index.test.ts
 * holds the two together), without its small globules, thin jets and dust.
 *
 * Shells are star-shaped surfaces from the slow wind's density
 * (g = 1 - a (1 - e^(-2b cos^2)) / (1 - e^(-2b)), radius ~ g^(-1/5)) and pairs of lobes. Every direction spends the
 * star's photons on the gas it meets, so the order of the layers is an outcome, not an input.
 */
type V3 = readonly [number, number, number];
const { exp, sin, cos, sqrt, abs, floor, min, max, PI } = Math;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mad = (a: V3, b: V3, s: number): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const unit = (a: V3): V3 => { const l = 1 / max(sqrt(dot(a, a)), 1e-30); return [a[0] * l, a[1] * l, a[2] * l]; };
const sstep = (a: number, b: number, x: number) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function mix(h: number): number {
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}
export const rnd = (seed: number, k: number) => (mix(mix((seed + 0x9e3779b9) >>> 0) ^ Math.imul(k, 0x85ebca6b)) + 0.5) / 4294967296;
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, 0, -1, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1];
const GZ = [0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 1, 0, -1];
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function noise(px: number, py: number, pz: number, s: number): number {
  const fx = floor(px), fy = floor(py), fz = floor(pz), x = px - fx, y = py - fy, z = pz - fz, u = fade(x), v = fade(y), w = fade(z);
  const sh = Math.imul(s, 0x9e3779b9);
  let t = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1, b = c >> 1 & 1, d = c >> 2;
    const h = mix(Math.imul(fx + a, 0x8da6b343) ^ Math.imul(fy + b, 0xd8163841) ^ Math.imul(fz + d, 0xcb1ab31f) ^ sh) & 15;
    t += (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w) * (GX[h]! * (x - a) + GY[h]! * (y - b) + GZ[h]! * (z - d));
  }
  return t;
}
export function fbm(x: number, y: number, z: number, s: number, oct: number, gain = 0.5) {
  let a = 1, t = 0;
  for (let o = 0; o < oct; o++) { t += a * noise(x, y, z, s + 101 * o); x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; z = z * 2.03 + 5.7; a *= gain; }
  return t;
}
function net(x: number, y: number, z: number, s: number, oct: number) {
  let a = 1, t = 0, n = 0;
  for (let o = 0; o < oct; o++) { const r = 1 - min(1, 2.2 * abs(noise(x, y, z, s + 131 * o))); t += a * r * r * r; n += a; x = x * 2.1 + 3.3; y = y * 2.1 + 7.9; z = z * 2.1 + 1.3; a *= 0.55; }
  return t / n;
}

interface Lobe { axis: V3; len: number; wide: number }
interface Shell { scale: number; a: number; b: number; twist: number; core: number; axis: V3; lobes: Lobe[]; rim: number; rimH: number; body: number; thick: number; lean: number; fill: number }
interface Knot { dir: V3; r: number; size: number; peak: number }
export type NebulaKind = 'round' | 'elliptical' | 'bipolar' | 'multipolar';
export interface Nebula {
  seed: number; kind: NebulaKind; radiusPc: number; shells: Shell[];
  warp: number; clump: number; threads: number; stretch: number; freq: number; fold: number; lump: number;
  ism: V3; ismPush: number; q: number; uLow: number; nitrogen: number;
  /** The star's temperature (kK), the shares of its ionising photons above 24.6 and 54.4 eV, and [O III] over its strength in gas at 11500 K. */
  starK: number; qHe1: number; qHe: number; hot: number;
  /** Fine radial rays beyond the rim, raggedness of the shells' ends, how much the body thins outward (0 to 1). */
  rays: number; ragged: number; slope: number;
  halo: number; ringAmp: number; ringStep: number; ringPhase: number; haloR: number; ansae: Knot[];
  /** One-sided wind (ln density toward this side); ring thrown off by a partner: peak density, radius, opening (cosine), axis. */
  lop: V3; torus: number; torusR: number; torusW: number; torusAxis: V3;
  /** Grid radius, and the main shell's outer edge, in the shape's own unit. */
  rOut: number; edge: number;
}
function randDir(s: number, k: number): V3 { const z = 2 * rnd(s, k) - 1, f = 2 * PI * rnd(s, k + 1), r = sqrt(max(0, 1 - z * z)); return [r * cos(f), r * sin(f), z]; }
export function rotate(p: V3, k: V3, t: number): V3 { const c = cos(t), s = sin(t), q = cross(k, p), d = dot(k, p) * (1 - c); return [p[0] * c + q[0] * s + k[0] * d, p[1] * c + q[1] * s + k[1] * d, p[2] * c + q[2] * s + k[2] * d]; }
const p8 = (x: number) => { x *= x; x *= x; return x * x; };

function windLaw(s: Shell, c: number) { return 1 - s.a * (1 - exp(-2 * s.b * c * c)) / (1 - exp(-2 * s.b)); }
export function surface(s: Shell, n: V3) {
  const r = s.core * windLaw(s, dot(n, s.axis)) ** -0.2;
  if (!s.lobes.length) return s.scale * r;
  let sum = p8(r);
  for (const l of s.lobes) {
    const cl = dot(n, l.axis); if (cl <= 0) continue;
    const h = l.len / 2; sum += p8((2 * cl / h) / (cl * cl / (h * h) + (1 - cl * cl) / (l.wide * l.wide)));
  }
  return s.scale * sum ** 0.125;
}
function shellGas(s: Shell, x: number, soft: number, uneven: number, ragged: number, slope: number) {
  if (x > 1) x = 1 + (x - 1) * ragged;
  const end = 0.03 + 0.10 * slope + soft;
  const inner = sstep(1 - soft, 1 + soft, x), out = 1 - sstep(s.thick * (1 - 1.6 * end), s.thick * (1 + end), x);
  const t = min(1, max(0, (x - 1) / max(s.thick - 1, 1e-6)));
  return inner * out * (s.rim * uneven * exp(-max(x - 1, 0) / s.rimH) + s.body * ((1 - slope) * (0.75 + 0.5 * t * t) + slope * 1.5 * (1 - 0.85 * t) ** 1.5)) + s.fill * (1 - inner);
}
function wind(N: Nebula, d: V3, rr: number, outer: number, wig: number, eddy: number) {
  const s = N.shells[N.shells.length - 1]!, eq = windLaw(s, dot(d, s.axis));
  let c = 0.5 + 0.5 * cos(2 * PI * (rr / N.ringStep + N.ringPhase + wig)); c *= c;
  return N.halo * (0.25 + 0.75 * eq) * s.scale * s.scale / (rr * rr) * (1 + N.ringAmp * c * c) * sstep(0.95 * outer, 1.05 * outer, rr) * (1 - sstep(0.85 * N.haloR, N.haloR, rr)) * eddy;
}
/** Hydrogen density (the shape's own unit) along direction n at radius r. octaves: of the finest clumps; a map leaves out those its cells cannot hold. */
export function nebulaGas(N: Nebula, n: V3, r: number, octaves = 7): number {
  const f = N.freq, x = n[0] * r, y = n[1] * r, z = n[2] * r, amp = N.warp * min(1, r * 2.5);
  const w: V3 = [fbm(x * f + 1.7, y * f, z * f, N.seed ^ 11, 4), fbm(x * f, y * f + 5.1, z * f, N.seed ^ 12, 4), fbm(x * f, y * f, z * f + 8.3, N.seed ^ 13, 4)];
  const p: V3 = [x + w[0] * amp, y + w[1] * amp, z + w[2] * amp], d = unit(p), m = dot(d, N.ism);
  const side = dot(d, N.lop), rr = sqrt(dot(p, p)) * (1 + N.ismPush * m * abs(m) * 0.5) * exp(0.35 * side), uneven = exp(min(0.7, 2.6 * fbm(d[0] * 1.9, d[1] * 1.9, d[2] * 1.9, N.seed ^ 17, 2)));
  const ragged = exp(N.ragged * 1.5 * fbm(d[0] * 3.1, d[1] * 3.1, d[2] * 3.1, N.seed ^ 18, 4, 0.6));
  let rho = 0, outer = 0;
  for (const s of N.shells) {
    const e = s.twist ? rotate(d, unit(cross(s.axis, [0.36, 0.48, 0.8])), -s.twist * (rr / s.scale - 1)) : d, R = surface(s, e);
    rho += (s.scale / R) ** s.lean * shellGas(s, rr / R, 0.012 + 0.12 * s.rimH, uneven, ragged, N.slope);
    outer = max(outer, R * s.thick);
  }
  if (N.torus > 0) { const c = dot(d, N.torusAxis) / N.torusW, x = (rr / N.torusR - 1) / 0.17; rho += N.torus * exp(-c * c) * (x < 0 ? exp(-x * x) : (rr / N.torusR) ** -2.5 * (1 - sstep(1.4, 2.4, rr / N.torusR))); }
  rho *= exp(side);
  // Gas behind the rim keeps the rim's lumps as rays: it streamed out, or was lit, along straight lines from the star.
  if (N.rays > 0) { const y = sstep(1, 1.35, rr / max(outer / N.shells[N.shells.length - 1]!.thick, 1e-6)); if (y > 0) rho *= exp(N.rays * y * (2.4 * fbm(d[0] * 13, d[1] * 13, d[2] * 13, N.seed ^ 19, 4, 0.75) - 0.1)); }
  if (rho < 1e-5 && rr > outer) return wind(N, d, rr, outer, 0.25 * w[0], exp(1.2 * N.clump * w[1]));
  const F = f * 1.6 * rr ** N.stretch, g = 0.35 * N.fold, k = mad(d, w, g), kx = k[0] * F, ky = k[1] * F, kz = k[2] * F;
  const c = fbm(kx, ky, kz, N.seed ^ 21, octaves, 0.62), t = N.threads > 0 ? net(kx * 1.3 + 4, ky * 1.3 + 4, kz * 1.3 + 4, N.seed ^ 31, 3) : 0;
  const big = noise(d[0] * 1.1 + rr * 0.5, d[1] * 1.1, d[2] * 1.1, N.seed ^ 41);
  rho *= max(exp(N.clump * 2.2 * c - 0.36 * N.clump * N.clump + N.lump * 2 * big) * (1 + N.threads * (3.2 * t - 0.7)), 0.05) * (1 + 1.6 * N.ismPush * max(m, 0));
  return rr > 0.6 * outer ? rho + wind(N, d, rr, outer, 0.25 * w[0], exp(0.5 * c * N.clump)) : rho;
}

/** Share of a black body's hydrogen-ionising photons that lie above E eV. */
export function photonsAbove(E: number, kK: number) {
  const n = (from: number) => { let t = 0; for (let i = 0; i < 400; i++) { const a = from + (i + 0.5) * 0.06; t += a * a / (exp(a) - 1) * 0.06; } return t; };
  const kT = kK * 0.08617; return n(E / kT) / n(13.6 / kT);
}
const seedOf = (id: number) => mix((Math.imul(id, 2654435761) + 77) >>> 0);
/** Final radius of the ionised gas, pc: a steady 42 km/s for 21 kyr spreads radii evenly up to this. */
export const PN_MAX_PC = 0.9;
export const PN_MIN_PC = 0.04;
/** Radius and shape class alone, for catalogues. Shares: 19 % round, 41 elliptical, 26 bipolar, 14 multipolar. */
export function nebulaClass(id: number): { radiusPc: number; kind: NebulaKind } {
  const s = seedOf(id), c = rnd(s, 2);
  return { radiusPc: PN_MIN_PC + (PN_MAX_PC - PN_MIN_PC) * rnd(s, 1), kind: c < 0.19 ? 'round' : c < 0.6 ? 'elliptical' : c < 0.86 ? 'bipolar' : 'multipolar' };
}

/** All the parameters of nebula `id`. Lanes are those of pn.cpp's draw(). */
export function drawNebula(id: number): Nebula {
  const S = seedOf(id), u = (k: number) => rnd(S, k), lin = (k: number, a: number, b: number) => a + (b - a) * u(k);
  const gauss = (k: number) => max(-2, min(2, sqrt(-2 * Math.log(u(k))) * cos(2 * PI * u(k + 5000))));
  const { radiusPc, kind } = nebulaClass(id), old = min(1, max(0, (radiusPc - 0.1) / 0.6)), axis = randDir(S, 10);
  const bi = kind === 'bipolar', shells: Shell[] = [];
  const m: Shell = { scale: 1, a: kind === 'round' ? lin(3, 0, 0.25) : kind === 'elliptical' ? lin(3, 0.45, 0.93) : bi ? 1 - 10 ** -lin(3, 1.6, 3.4) : lin(3, 0.2, 0.8),
    b: bi ? 10 ** lin(4, 0, 0.9) : lin(4, 0.3, 1.5), twist: 0, core: 1, axis, lobes: [], rim: 0, rimH: 0, body: 0, thick: 1, lean: 0, fill: 0 };
  if (kind === 'multipolar' || (bi && u(5) < 0.4)) {
    const pairs = bi ? 1 : 2 + floor(u(6) * 2.2);
    for (let i = 0; i < pairs; i++) {
      const a = i ? unit(mad(axis, randDir(S, 20 + 2 * i), lin(30 + i, 0.6, 1.3))) : axis;
      const L = bi ? lin(33, 1.6, 2.6) : lin(33 + i, 1.5, 2.8), W = L * lin(36 + i, 0.15, 0.36);
      m.lobes.push({ axis: a, len: L, wide: W });
      if (bi || i === 0 || u(160 + i) < 0.7) m.lobes.push({ axis: unit(mad([-a[0], -a[1], -a[2]], randDir(S, 40 + i), 0.05)), len: L * lin(43 + i, 0.88, 1.1), wide: W * lin(46 + i, 0.9, 1.1) });
    }
    if (bi) m.a = 0.5;
    m.core = bi ? lin(7, 0.28, 0.55) : lin(7, 0.5, 0.95);
  }
  if (u(50) < 0.45 * (1 - 0.6 * old)) m.twist = lin(51, 0.15, 0.6) * (u(52) < 0.5 ? -1 : 1);
  m.rim = lin(54, 1.2, 3.2); m.rimH = 10 ** lin(55, -1.25, -0.6); m.body = lin(56, 0.25, 0.8); m.thick = 1 + lin(57, 0.25, 0.9);
  m.lean = bi ? lin(58, 1.4, 2.2) : lin(58, 0.8, 2.2); m.fill = 10 ** lin(59, -2, -0.6);
  // A steady fast wind sweeps the slow one into a thin clean shell with little behind it.
  if (!bi && kind !== 'multipolar' && u(164) < 0.28) { m.body = lin(165, 0.02, 0.14); m.rimH = lin(166, 0.035, 0.09); m.thick = 1 + lin(167, 0.12, 0.35); m.fill = 10 ** lin(168, -2.5, -1.2); }
  if (u(60) < 0.45) {
    shells.push({ axis: unit(mad(axis, randDir(S, 61), 0.35)), scale: lin(63, 0.35, 0.62), a: lin(64, 0.3, 0.95), b: lin(65, 0.4, 2), rim: lin(66, 1.4, 3.2), rimH: lin(67, 0.03, 0.09),
      body: 0.3, thick: 1 + lin(68, 0.1, 0.3), lean: 1, fill: m.fill * 0.5, twist: m.twist * 0.6, core: 1, lobes: [] });
    m.fill = max(m.fill, 0.14);
  }
  shells.push(m);
  if (!bi && u(70) < 0.4) {
    const body = lin(72, 0.1, 0.28);
    shells.push({ axis, scale: m.thick * lin(71, 0.9, 1.05) * (1 - min(m.a, 0.9)) ** -0.12, a: m.a * 0.5, b: m.b, rim: 0, rimH: 1, body, thick: lin(73, 1.15, 1.6), lean: 0.6, fill: 0.8 * body, twist: 0, core: 1, lobes: [] });
  }
  // The star heats from 30 kK as its nebula grows, the heavier the faster, to 90-220 kK, and cools a little as it fades [A].
  const starK = (28 + (90 * 10 ** (0.38 * u(91) ** 1.6) - 28) * sstep(0, 1, radiusPc / lin(178, 0.05, 0.40))) * (1 - 0.2 * min(1, max(0, (radiusPc - 0.5) / 0.4)));
  const N: Nebula = { seed: S, kind, radiusPc, shells, freq: lin(80, 1.6, 3.2), warp: lin(81, 0.03, 0.14) * (0.6 + 0.6 * old), clump: lin(82, 0.24, 0.62) + 0.3 * old * u(78),
    stretch: u(79) < 0.6 ? lin(83, 0.6, 1.1) : lin(83, 0.12, 0.6), threads: u(84) < 0.62 ? lin(85, 0.2, 0.9) : 0, lump: lin(86, 0.15, 0.6), fold: lin(77, 0.2, 1.2),
    ism: randDir(S, 87), ismPush: min(1.15, (radiusPc / 0.9) ** 1.5 * 0.42 * exp(gauss(89))), q: 10 ** lin(90, -0.45, 0.45), starK, qHe1: photonsAbove(24.6, starK), qHe: photonsAbove(54.4, starK), hot: exp(-28800 * (1 / min(13800, 7500 + 35 * starK) - 1 / 11500)),
    rays: u(179) < 0.4 ? 0.12 + 0.7 * u(180) ** 2 : 0, ragged: lin(181, 0.05, 0.4), slope: 0.85 * u(182) ** 2, uLow: 10 ** lin(92, -1.25, -0.05),
    nitrogen: bi ? lin(93, 1.2, 3.5) : lin(93, 0.6, 1.6), halo: 0.035 * 10 ** lin(95, -0.4, 0.4), ringAmp: u(96) < 0.35 ? lin(97, 0.5, 1.4) : 0, ringStep: lin(98, 0.12, 0.25), ringPhase: u(99),
    lop: mad([0, 0, 0], randDir(S, 170), 0.26 * exp(0.8 * gauss(172))),
    // One nebula in five has a close pair inside; most strong waists and some others keep the ring they threw off.
    torus: u(173) < (bi ? 0.45 : kind === 'multipolar' ? 0.3 : 0.12) ? lin(174, 1.5, 5) : 0, torusR: (bi ? m.core : 1) * lin(175, 0.45, 0.95), torusW: lin(176, 0.1, 0.3), torusAxis: unit(mad(axis, randDir(S, 177), 0.15)),
    haloR: 0, ansae: [], rOut: 0, edge: m.thick };
  let top = 0, reach = 0;   // reach: with the tail that the gas streaming past draws out
  for (let i = 0; i < 4000; i++) {
    const d = randDir(S, 20000 + 2 * i), m = dot(d, N.ism), k = (1 + N.ismPush * m * abs(m) * 0.5) * exp(0.35 * dot(d, N.lop));
    for (const s of shells) { const r = surface(s, d) * s.thick; top = max(top, r); reach = max(reach, r / k); }
  }
  N.haloR = top * lin(100, 1.8, 3.2); N.rOut = 1.08 * reach;
  if (u(110) < 0.33) {
    const jet = unit(mad(axis, randDir(S, 111), 0.25)), bend = lin(113, -0.35, 0.35), count = 1 + floor(u(116) * 2.5), turn = unit(cross(jet, [0.6, 0, 0.8]));
    for (let i = 0; i < count; i++) for (const sg of [-1, 1]) {
      const up = Number(sg > 0), r = max(1, surface(m, jet)) * (m.thick * lin(117, 0.95, 1.3) + 0.22 * i) * lin(120 + 2 * i + up, 0.96, 1.04), d = rotate(jet, turn, bend * (r - 1));
      const size = lin(130 + 2 * i + up, 0.035, 0.07);
      N.ansae.push({ dir: [d[0] * sg, d[1] * sg, d[2] * sg], r, size, peak: lin(140, 1.6, 4) });
      N.rOut = max(N.rOut, (r + 3 * size) * 1.03);
    }
  }
  N.haloR = max(N.haloR, 1.1 * N.rOut);
  return N;
}

/** Octahedral map, as hii_oct in the march. */
export function octDir(u: number, v: number): V3 {
  let x = 2 * u - 1, y = 2 * v - 1; const z = 1 - abs(x) - abs(y);
  if (z < 0) { const a = x; x = (1 - abs(y)) * (a >= 0 ? 1 : -1); y = (1 - abs(a)) * (y >= 0 ? 1 : -1); }
  return unit([x, y, z]);
}
export function octUv(d: V3): [number, number] {
  const s = 1 / (abs(d[0]) + abs(d[1]) + abs(d[2])); let x = d[0] * s, y = d[1] * s;
  if (d[2] < 0) { const a = x; x = (1 - abs(y)) * (a >= 0 ? 1 : -1); y = (1 - abs(a)) * (y >= 0 ? 1 : -1); }
  return [0.5 * x + 0.5, 0.5 * y + 0.5];
}
/** Cell radii go as k^1.3: finer near the star. */
export const PN_POWER = 1.3;
/** Solid angle of a texel over that of the whole sphere. */
export function texelShare(i: number, j: number, n: number) {
  let x = abs(2 * (i + 0.5) / n - 1), y = abs(2 * (j + 0.5) / n - 1); const z = 1 - x - y;
  if (z < 0) { const a = x; x = 1 - y; y = 1 - a; }
  return (x * x + y * y + z * z) ** -1.5 / (PI * n * n);
}

/** Volume each of m radial slices stands for when a map is read by interpolating between slices (unit ball: 4 pi / 3). */
export function sliceVolumes(m: number) {
  const holds = new Float64Array(m);
  for (let i = 0; i < 16 * m; i++) {
    const x = (i + 0.5) / (16 * m), q = min(m - 1, max(0, x * m - 0.5)), k = floor(q), v = 4 / 3 * PI * (((i + 1) / (16 * m)) ** (3 * PN_POWER) - (i / (16 * m)) ** (3 * PN_POWER));
    holds[k]! += v * (1 - q + k); if (q > k) holds[k + 1]! += v * (q - k);
  }
  return holds;
}

export interface NebulaMap {
  n: number; m: number;
  /** n x n directions (x fastest) x m radii (slowest), 4 floats: high ions, hydrogen, low ions, He II. Each integrates to 1 over the grid's unit ball. */
  light: Float32Array;
  /** Totals before normalising, in units of H-beta: [O III] 5007+4959, H-beta, [N II] + [S II], He II 4686. */
  totals: [number, number, number, number];
  /** Root mean square radius of the hydrogen light, in rOut. */
  rms: number;
}

export function nebulaMap(N: Nebula, n: number, m: number): NebulaMap {
  const R = N.rOut, nn = n * n, rho = new Float32Array(nn * m), S = new Float32Array(nn * m), H = new Float32Array(nn * m), H1 = new Float32Array(nn * m);
  const rad = (k: number) => R * (k / m) ** PN_POWER, mid = Array.from({ length: m }, (_, k) => rad(k + 0.5)), width = mid.map((_, k) => rad(k + 1) - rad(k));
  const share = new Float64Array(nn), dirs: V3[] = [];
  // Two cells to an eddy.
  const octaves = max(2, min(7, 1 + floor(Math.log2(n / 3.5449 / 2 / (1.6 * N.freq)))));
  let whole = 0;
  for (let c = 0; c < nn; c++) { const i = c % n, j = floor(c / n); dirs.push(octDir((i + 0.5) / n, (j + 0.5) / n)); whole += share[c] = texelShare(i, j, n); }
  for (let c = 0; c < nn; c++) for (let k = 0; k < m; k++) rho[c * m + k] = nebulaGas(N, dirs[c]!, mid[k]!, octaves);
  // Outer knots, never narrower than the grid can hold; a wider one is thinner, with the same light.
  for (const K of N.ansae) {
    const size = max(K.size, 1.2 * R / m * PN_POWER, 1.1 * K.r * 3.5449 / n), peak = K.peak * (K.size / size) ** 1.5;
    for (let c = 0; c < nn; c++) {
      const d = dirs[c]!, th = Math.hypot(d[0] - K.dir[0], d[1] - K.dir[1], d[2] - K.dir[2]) * K.r / size;
      if (th < 3.2) for (let k = 0; k < m; k++) { const z = (mid[k]! - K.r) / size; if (abs(z) < 3.2) rho[c * m + k]! += peak * exp(-0.5 * (th * th + z * z)); }
    }
  }
  let need = 0;
  for (let c = 0; c < nn; c++) { let t = 0; for (let k = 0; k < m; k++) t += min(rho[c * m + k]!, 4) ** 2 * mid[k]! ** 2 * width[k]!; need += share[c]! / whole * t; }
  const Q = need * N.q, QH = Q * N.qHe, Q1 = Q * N.qHe1;
  for (let c = 0; c < nn; c++) {
    let s = Q, h = QH, g = Q1;
    for (let k = 0; k < m; k++) {
      const o = c * m + k, use = rho[o]! ** 2 * mid[k]! ** 2 * width[k]!, s1 = s * exp(-use / max(s, 1e-9 * Q)), h1 = h * exp(-0.55 * use / max(h, 1e-9 * Q)), g1 = g * exp(-0.12 * use / max(g, 1e-9 * Q));
      S[o] = (s + s1) / (2 * Q); H[o] = (h + h1) / (2 * QH); H1[o] = (g + g1) / (2 * Q1); s = s1; h = h1; g = g1;
    }
  }
  // Light from the glowing gas reaches into shadows: a share of the mean over neighbouring directions.
  const at = (i: number, j: number) => { const p = octUv(octDir((i + 0.5) / n, (j + 0.5) / n)); return min(n - 1, floor(p[1] * n)) * n + min(n - 1, floor(p[0] * n)); };
  const step = max(1, floor(n / 60));
  const light = new Float32Array(4 * nn * m), totals: [number, number, number, number] = [0, 0, 0, 0];
  const holds = sliceVolumes(m);
  let rms = 0;
  for (let c = 0; c < nn; c++) {
    const i = c % n, j = floor(c / n), near = i >= step && j >= step && i < n - step && j < n - step
      ? [c - step, c + step, c - step * n, c + step * n] : [at(max(0, i - step), j), at(min(n - 1, i + step), j), at(i, max(0, j - step)), at(i, min(n - 1, j + step))];
    for (let k = 0; k < m; k++) {
      const o = c * m + k, r = mid[k]!, d = rho[o]!;
      const s = 0.88 * S[o]! + 0.03 * (S[near[0]! * m + k]! + S[near[1]! * m + k]! + S[near[2]! * m + k]! + S[near[3]! * m + k]!);
      const U = s * N.q / (max(d, 1e-6) * r * r), ion = U / (U + 0.012 * N.uLow), helium = H1[o]! / (H1[o]! + 0.05), low = 1 - helium / (1 + (U / (0.25 * N.uLow)) ** -1.8), he = H[o]! / (H[o]! + 0.05), em = d * d * ion;
      const vol = share[c]! / whole * holds[k]!, q = 4 * (k * nn + c);
      const out = [em * 13 * N.hot * (1 - low) * (1 - 0.92 * he), em, em * ion * low * (5.5 * N.hot ** 0.75 * N.nitrogen + 1.6 * low), em * he * 1.1];
      for (let a = 0; a < 4; a++) { light[q + a] = out[a]!; totals[a]! += out[a]! * vol; }
      rms += em * vol * (r / R) ** 2;
    }
  }
  rms = sqrt(rms / totals[1]);
  for (let q = 0; q < light.length; q++) light[q]! /= max(totals[q & 3]!, 1e-30);
  return { n, m, light, totals, rms };
}

/** Place (outer radii) and head radius; axis of the tail and its length; share of the globules' light, stretch of the head, bend, seed. */
export interface Globule { at: V3; size: number; tail: V3; long: number; light: number; stretch: number; bend: number; seed: number }
export const GLOBULES_MAX = 384;
/** Dense clumps the star lights from one side, and the share of the nebula's hydrogen and low-ion light they give. None in half of all nebulae [A]. */
export function globules(N: Nebula): { list: Globule[]; share: number } {
  const S = N.seed ^ 0x61b, u = (k: number) => rnd(S, k), list: Globule[] = [];
  if (u(0) < 0.5) return { list, share: 0 };
  const most = floor(30 + (GLOBULES_MAX - 30) * u(1) ** 1.5), ring = 0.55 + 0.35 * u(2), spread = 0.10 + 0.22 * u(3), typical = 0.006 * 2.2 ** u(4), m = N.shells[N.shells.length - 1]!;
  let all = 0;
  for (let i = 0; i < 4 * most && list.length < most; i++) {
    const k = 10 + 16 * i, d = randDir(S, k);
    // They gather where the slow wind was thick, in groups.
    const thick = windLaw(m, dot(d, m.axis)) ** 0.5, group = 0.5 + 1.4 * fbm(d[0] * 2.3, d[1] * 2.3, d[2] * 2.3, S ^ 5, 3);
    if (u(k + 2) > thick * group) continue;
    const z = sqrt(-2 * Math.log(u(k + 3))) * cos(2 * PI * u(k + 4)), r = min(1.35, max(0.3, ring + spread * z)), size = typical * exp(0.55 * max(-1.5, min(2.4, sqrt(-2 * Math.log(u(k + 5))) * cos(2 * PI * u(k + 6)))));
    // Tails point away from the star, give or take; one in four has next to none.
    const tail = unit(mad(d, randDir(S, k + 7), 0.12)), long = u(k + 9) < 0.25 ? 0 : size * (2 + 11 * u(k + 10) ** 1.3), light = size * size * (0.3 + 1.4 * u(k + 11)) / r;
    all += light;
    list.push({ at: [d[0] * r, d[1] * r, d[2] * r], size, tail, long, light, stretch: 0.7 + 1.1 * u(k + 12) ** 2, bend: 2 * u(k + 13) - 1, seed: u(k + 14) });
  }
  for (const g of list) g.light /= all;
  // As much as their faces take of the star's light, and little enough to leave the nebula its own.
  return { list, share: min(0.12, 4 * list.reduce((t, g) => t + (g.size / Math.hypot(...g.at)) ** 2 / 4, 0)) };
}
