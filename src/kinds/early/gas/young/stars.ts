/**
 * One early galaxy from near by (cloud/early-universe galaxy_view.py, light.py, galaxies.py, by line): old stars, young stars, glowing gas and dust as separate densities, each brought to the total of the
 * galaxy's record, so that the light of the picture is the light of the galaxy. Clumps live on orbits and have times of birth and fading. This side makes the numbers of a record; young.wgsl marches them.
 */
import SED from '../../../../generated/default_sed_v2.json';
import { filmRgb } from '../../film';

const { exp, log, log10, min, max, sqrt, sin, cos, floor, abs, PI, cosh, ceil } = Math, clamp = (x: number, a: number, b: number) => min(b, max(a, x));
type Triple = [number, number, number];
/** What the old record tells of a galaxy at one moment (galaxies.py, record): kpc, suns, suns a year, km/s, Gyr. */
export interface YoungRecord { id: string; z: number; t: number; Ms: number; sfr: number; quiet: number; re: number; mu: number; vrot: number; settled: number; clumpy: number; auv: number; lagn: number; red: number; bar: number; arms: number; thick: number }

const M64 = (1n << 64n) - 1n;
/** Uniform number for an identity and a lane. */
export function hash01(id: bigint, lane: number): number {
  let h = (id + ((BigInt(lane) * 0x9E3779B97F4A7C15n + 0x632BE59BD9B4E019n) & M64)) & M64;
  h = ((h ^ (h >> 30n)) * 0xBF58476D1CE4E5B9n) & M64; h = ((h ^ (h >> 27n)) * 0x94D049BB133111EBn) & M64; h ^= h >> 31n;
  return (Number(h >> 11n) + .5) / 2 ** 53;
}
/** The normal curve's own inverse: Acklam's fit, brought home by one step of Halley. */
function ndtri(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number) => (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1), q = p - .5, r = q * q;
  let x = p < .02425 ? tail(sqrt(-2 * log(p))) : p > .97575 ? -tail(sqrt(-2 * log(1 - p))) : (((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
  for (let k = 0; k < 2; k++) { const e = below(x) - p, u = e * sqrt(2 * PI) * exp(x * x / 2); x -= u / (1 + x * u / 2); }
  return x;
}
/** Share of the normal curve under x: its series, and a fraction in the tails. */
function below(x: number): number { const z = abs(x); let v: number; if (z < 3) { let t = z, s = z; for (let n = 1; n < 200 && t > 1e-18; n++) { t *= z * z / (2 * n + 1); s += t; } v = .5 + s * exp(-z * z / 2) / sqrt(2 * PI); } else { let f = 0; for (let n = 60; n > 0; n--) f = n / (z + f); v = 1 - exp(-z * z / 2) / sqrt(2 * PI) / (z + f); } return x < 0 ? 1 - v : v; }
export const normal = (id: bigint, lane: number): number => ndtri(hash01(id, lane));

/** Giant star-forming clumps alive now: place, size, share of young light, how much of their life is gone. */
export function clumps(g: YoungRecord): number[][] {
  const Rd = g.re / 1.68, id = BigInt(g.id), n = 26;
  const all = Array.from({ length: n }, (_, i) => {
    const one = (id + BigInt(i) * 1000003n) & M64, life = .12 + .35 * hash01(one, 60), ph = g.t / life + hash01(one, 61), turn = floor(ph), age = (ph - turn) * life, now = one ^ ((BigInt(turn) * 0x9E3779B97F4A7C15n) & M64), u = (l: number) => hash01(now, l);
    const R = Rd * (.35 + 2.6 * u(62) ** .8) * (1 - .35 * (age / life)), om = g.vrot / sqrt(R * R + (.4 * Rd) ** 2) * 1.0227, phi = 2 * PI * u(63) + om * age, m = min(u(64) ** -.75, 12) * sin(PI * clamp(age / life, 0, 1)) ** .7;
    return { x: R * cos(phi), y: R * sin(phi), z: g.thick * Rd * .5 * normal(now, 66), m, u: u(65), gone: age / life };
  }), sum = all.reduce((a, c) => a + c.m, 0), top = max(...all.map(c => c.m)), share = .07 + .42 * g.clumpy;
  return all.map(c => [c.x, c.y, c.z, Rd * (.09 + .12 * g.clumpy) * (c.m / top) ** .33 * (.8 + .5 * c.u), share * c.m / sum, c.gone]);
}

// noise.py
function hash(i: number, j: number, k: number, s: number): number { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(s, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); return h ^ (h >>> 13); }
const slope = (h: number, x: number, y: number, z: number) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return (h & 1 ? -u : u) + (h & 2 ? -v : v); };
export function perlin(x: number, y: number, z: number, s: number): number {
  const i = floor(x), j = floor(y), k = floor(z); x -= i; y -= j; z -= k; const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10), at = (a: number, b: number, c: number) => slope(hash(i + a, j + b, k + c, s), x - a, y - b, z - c), row = (b: number, c: number) => at(0, b, c) * (1 - u) + at(1, b, c) * u;
  return (row(0, 0) * (1 - v) + row(1, 0) * v) * (1 - w) + (row(0, 1) * (1 - v) + row(1, 1) * v) * w;
}
function fbm(x: number, y: number, z: number, s: number, octaves: number, gain: number): number { let a = 1, t = 0, v = 0; for (let o = 0, n = ceil(octaves); o < n; o++) { t += a * min(1, octaves - o) * perlin(x, y, z, s + o); v += a * a * .075; [x, y, z] = [1.6 * y + 1.2 * z + 7.1, -1.6 * x + .72 * y - .96 * z + 3.7, -1.2 * x - .96 * y + 1.28 * z + 1.3]; a *= gain; } return t / sqrt(v); }
function ridge(x: number, y: number, z: number, s: number, octaves: number, gain: number): number { let a = 1, t = 0, v = 0, c = 1; for (let o = 0, n = ceil(octaves); o < n; o++) { let p = 1 - min(1, abs(perlin(x, y, z, s + o)) * 2.2); p = p * p * c; t += a * min(1, octaves - o) * p; v += a; c = min(1, p * 1.8); [x, y, z] = [1.6 * y + 1.2 * z + 7.1, -1.6 * x + .72 * y - .96 * z + 3.7, -1.2 * x - .96 * y + 1.28 * z + 1.3]; a *= gain; } return t / v; }

/** The 13 numbers of the shape: length of the disc, its thickness, how settled, arms, tangent of their pitch, bar, bulge, its size and flatness, clumpiness, spread of the turbulence, twist, how deep dust buries it. */
export type Shape = readonly number[];
/** Old stars, young stars, nebula, gas, stars in clumps: relative densities. */
export function fields(x: number, y: number, z: number, p: Shape, c: readonly (readonly number[])[], octaves: number, seed: number, out: Float64Array): void {
  const [Rd, th, settled, arms, pitch, bar, bulge, rb, qb, clumpy, sg, twist, bury] = p as unknown as [number, number, number, number, number, number, number, number, number, number, number, number, number], a = .55 * (1 - settled) * Rd;
  if (a > .02 * Rd) { const k = .45 / Rd, wx = perlin(x * k + 3.1, y * k, z * k, seed + 50) * a * 2, wy = perlin(x * k, y * k + 9.2, z * k, seed + 51) * a * 2, wz = perlin(x * k, y * k, 5.5, seed + 52) * a * 1.1; x += wx; y += wy; z += wz; }
  const R2 = x * x + y * y, R = sqrt(R2) + 1e-9, h = th * Rd * (.75 + .25 * R / Rd); let arm = 1, armg = 1;
  if (arms > 0) { const w = fbm(x * .55 / Rd, y * .55 / Rd, 2.2, seed + 60, 2, .6) * .5; let s = cos(arms * (Math.atan2(y, x) - log(R / Rd + .12) / pitch - twist) + w * 1.6); const amp = min(1, R / (.7 * Rd)) * exp(-((R / (4.2 * Rd)) ** 4)); s += .25 * s * abs(s); arm = 1 + .30 * amp * s; armg = exp(1.9 * amp * (1 - .8 * bury) * (s - .6)); }
  let disc = exp(-sqrt(R2 + .01 * Rd * Rd) / Rd); if (R > 3.6 * Rd) disc *= exp(-.55 * (R / Rd - 3.6) - .3 * (R / Rd - 3.6) ** 2);
  const v = cosh(min(abs(z) / h, 20)) ** -2 / h; let old = (1 - bulge) * disc * v * arm / (4 * PI * Rd * Rd);
  if (bar > 0) { const L = 1.1 * Rd, xb = x * cos(twist) + y * sin(twist), yb = -x * sin(twist) + y * cos(twist), e = (xb / L) ** 2 + (yb / (.32 * L)) ** 2 + (z / (.28 * L)) ** 2; old += bar * (1 - bulge) * .7 * exp(-1.6 * e) / (.32 * .28 * L ** 3 * 2.75); }
  const rs = sqrt(R2 + (z / qb) ** 2); old += bulge * rb / (2 * PI * qb) / (rs + .03 * rb) / (rs + rb) ** 3; out[0] = old;
  const hg = h * (.35 + .45 * (1 - settled) + 1.7 * bury), vg = exp(-.5 * (z / hg) ** 2) / hg; if (vg * hg < 1e-4) { out[1] = out[2] = out[3] = out[4] = 0; return; }
  const k = 1 / (.42 * Rd * (.5 + .8 * clumpy)), sh = settled * 1.1 * log(R / Rd + .3), xs = x * cos(sh) - y * sin(sh), ys = x * sin(sh) + y * cos(sh), q1 = perlin(xs * k * .7, ys * k * .7, z * k, seed + 1), q2 = perlin(xs * k * .7 + 5.2, ys * k * .7 + 1.3, z * k, seed + 2);
  const n = fbm((xs + q1 * .8 / k) * k, (ys + q2 * .8 / k) * k, z * k * 1.4, seed + 3, octaves, .62), r = ridge((xs + q2 * .6 / k) * k * 1.3, (ys + q1 * .6 / k) * k * 1.3, z * k * 1.8, seed + 20, max(octaves - .5, 1), .62);
  let dg = exp(-R / (1.5 * Rd)) * vg * (1 - .8 * exp(-((R / (.45 * Rd)) ** 2)) * (bulge > .1 ? settled : 0)); if (R > 3.2 * Rd) dg *= exp(-.8 * (R / Rd - 3.2) ** 2);
  if (settled < .75) { const cav = perlin(xs * k * .55 + 11, ys * k * .55, z * k * .55, seed + 77); dg *= 1 - (1 - settled / .75) * .97 / (1 + exp(-(cav - .02) * 16)); }
  let gas = dg * exp(sg * n - .5 * sg * sg) * (.35 + .5 * bury + 2.6 * r * r) * armg, cl = 0, ne = 0, hole = 1; out[1] = dg * exp(1.4 * (sg * n - .7 * sg * sg)) * armg ** 1.4 * (.25 + 2.2 * r) * exp(-R / (3 * Rd));
  for (const [cx, cy, cz, s, w, gone] of c as readonly (readonly [number, number, number, number, number, number])[]) {
    const fl = max(1, s / (1.3 * h * (1 - .75 * bury))), dx = x - cx, dy = y - cy, dz = (z - cz * (1 - .85 * bury)) * fl; let d2 = (dx * dx + dy * dy + dz * dz) / (s * s); if (d2 > 40) continue;
    d2 *= exp(.9 * (.38 - r) + .22 * n); const b = w * fl / (15.75 * s ** 3) * exp(-.5 * d2) * (.35 + 2 * r * r + .25 * exp(.8 * n)), d = sqrt(d2); cl += b;
    ne += b * .6 + w / (30 * s ** 3) * exp(-(((d - 1.6 - .7 * gone) / .75) ** 2)) * (.05 + 3.5 * r * r); hole *= 1 - .8 * (1 - .85 * bury) * exp(-.5 * d2 / 1.6); gas += (.22 + 1.6 * bury * bury) * w / (30 * s ** 3) * exp(-(((d - 2 - .7 * gone) / .8) ** 2)) * (.1 + 3 * r * r);
  }
  out[2] = ne; out[3] = gas * hole; out[4] = cl;
}
/** Volume integrals of the densities, on n by n by n/2 places. */
export function norms(p: Shape, c: readonly (readonly number[])[], seed: number, n: number, box: number): number[] {
  const s = [0, 0, 0, 0, 0], o = new Float64Array(5), m = n >> 1; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < m; k++) { fields(box * (2 * (i + .5) / n - 1), box * (2 * (j + .5) / n - 1), box * .45 * (2 * (k + .5) / m - 1), p, c, 3, seed, o); for (let a = 0; a < 5; a++) s[a]! += o[a]!; }
  return s.map(v => { const w = v * (2 * box) ** 2 * .9 * box / (n * n * m); return w > 1e-12 ? w : 1e30; });
}

// ---- light.py: spectra of the engine's own table of stars
const WAVE = SED.scrubber.wavelength_um, W = WAVE.length, line = (x: number, xs: readonly number[], ys: ArrayLike<number>): number => { if (x <= xs[0]!) return ys[0]!; if (x >= xs[xs.length - 1]!) return ys[xs.length - 1]!; let a = 0, b = xs.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (xs[m]! <= x) a = m; else b = m; } return ys[a]! + (ys[b]! - ys[a]!) * (x - xs[a]!) / (xs[b]! - xs[a]!); };
const K = SED.scrubber.k_ext.map(k => k / line(.55, WAVE, SED.scrubber.k_ext)), LOGZ = SED.grids.log10_z_solar, AGES = SED.grids.log10_age_yr.map((a: number) => 10 ** a), EDGE = [0, ...AGES.slice(1).map((a, i) => sqrt(a * AGES[i]!)), AGES[AGES.length - 1]!];
const UNIT = SED.units.lum_1e6_lsun_r_to_nmgy_mpc2 * 1e-6 * 3.631e-29 * 4 * PI * (3.0857e24) ** 2;
type Light = Float64Array;
const mixed = (n: number, f: (i: number) => number): Light => Float64Array.from({ length: n }, (_, i) => f(i));
/** erg/s/Hz for each sun formed, by wavelength, for a rate that rises or falls with e-fold `tau`, Gyr, seen `age` Gyr after it began. `young`: only ages below this, years; below 0: only ages above. */
export function population(age: number, logz: number, tau: number | null, neb = 1, young?: number): Light {
  const T = age * 1e9, k = tau === null ? 0 : 1 / (tau * 1e9), z = clamp(logz, LOGZ[0]!, LOGZ[LOGZ.length - 1]!), j = min(max(LOGZ.findIndex((v: number) => v > z) - 1, LOGZ.some((v: number) => v > z) ? 0 : LOGZ.length - 2), LOGZ.length - 2), f = (z - LOGZ[j]!) / (LOGZ[j + 1]! - LOGZ[j]!), out = new Float64Array(W);
  AGES.forEach((_, a) => {
    let lo = min(EDGE[a]!, T), hi = min(EDGE[a + 1]!, T); if (young !== undefined) { if (young > 0) hi = min(hi, young); else lo = max(lo, -young); hi = max(hi, lo); }
    const w = tau === null ? hi - lo : (exp(k * hi) - exp(k * lo)) / k; if (!w) return;
    for (const [q, share] of [[j, 1 - f], [j + 1, f]] as const) { const m = share * w * UNIT / SED.grids.mass_to_light_r_solar[q]![a]!, S = SED.scrubber.star_cont[q]![a]!, N = SED.scrubber.star_neb_delta[q]![a]!; for (let i = 0; i < W; i++) out[i]! += m * ((WAVE[i]! < .0912 ? 0 : S[i]!) + neb * N[i]!); }
  });
  const all = tau === null ? T : (exp(k * T) - 1) / k; return out.map(v => v / all);
}
const metals = (Ms: number, z: number): number => clamp(.10 - .30 * max(10.4 - log10(max(Ms, 1e5)), 0) - .085 * min(z, 10), -2.2, .3);
/** Light of gas falling into a hole, for each erg/s of all its output, with broad lines. */
function quasar(l: number): number { let f = l > .1216 ? (l / .3) ** .44 : (.1216 / .3) ** .44 * (l / .1216) ** 1.57; f += .55 * exp(-.5 * (log(l / 3) / .55) ** 2) * 6; for (const [l0, w, a] of [[.1216, .02, 3], [.1549, .018, 1.1], [.1909, .02, .5], [.2798, .015, .5], [.4861, .014, .5], [.6563, .013, 2.2]] as const) f += a * f * exp(-.5 * (log(l / l0) / w) ** 2); return f / (5 * 2.99792e14 / .3); }
const planck = (T: number, l: number) => 1.4745e-47 * (2.99792e14 / l) ** 3 / Math.expm1(min(14387.8 / (l * T), 500));
/** Compact red source: a dense envelope of gas near 5000 K with a deep Balmer break, a faint blue host, broad H-alpha. */
function redDot(l: number): number { let f = planck(5000, l) / planck(5000, .55); f *= 1 - .75 / (1 + exp(min((l - .372) / .008, 300))); return f + (l > .0912 ? .05 * (l / .3) ** -.2 : 0) + 5 * exp(-.5 * (log(l / .6563) / .013) ** 2); }
/** Rest light of a whole galaxy: old stars, stars under 10 Myr with their gas, nucleus. */
function spectrum(g: YoungRecord, auv: number): [Light, Light, Light] {
  const z0 = metals(g.Ms, g.z), start = g.z > 3 ? .25 + .55 * min(g.t / 3, 1) : .7, T = max(g.t * start, .03), formed = g.Ms / .6, s = clamp(g.sfr * T * 1e9 / formed, 1e-3, 30), f = (k: number) => (abs(k) > 1e-6 ? k / Math.expm1(k) : 1) - s;
  let a = -35, b = 12; for (let i = 0; i < 200; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; } const k = (a + b) / 2, old = population(T, z0, abs(k) > 1e-6 ? T / k : null, 0, -1e7), young = population(.01, z0, null), av = auv / line(.15, WAVE, K);
  return [mixed(W, i => formed * old[i]! * (.35 + .65 * 10 ** (-.4 * av * K[i]!))), mixed(W, i => g.sfr * 1e7 * young[i]! * 10 ** (-.4 * av * K[i]!)), mixed(W, i => g.red ? 10 ** 43.6 / 5.5e14 * redDot(WAVE[i]!) : g.lagn * quasar(WAVE[i]!) * 10 ** (-.4 * .2 * K[i]!))];
}
/** What the march takes: shape, clumps, integrals, light of old stars, young stars, nebula and clumps, dimming by dust, light it scatters. */
export interface Young { p: number[]; c: number[][]; seed: number; nrm: number[]; E: Triple[]; kap: Triple; J0: Triple; Rd: number; stars: Triple; nuc: Triple }
const RED = [.612, .55, .455] as const;
const LYMAN = [[1215.67, 1], [1025.72, .47], [972.537, .27], [949.743, .18], [937.803, .13], [930.748, .1]] as const, thickAt = (z: number) => max(.751 * ((1 + z) / 4.5) ** 2.9 - .132, 0) * (z > 5 ? ((1 + z) / 6) ** 7 : 1);
/** Mean share of light, um as it comes in, that reaches us from redshift z through the hydrogen on the way (gas.py, transmission). `neutral`: share of that gas not yet lit through at z. */
export function through(um: number, z: number, neutral: number): number {
  const lam = um * 1e4; let tau = 0; for (const [l0, s] of LYMAN) { const zl = lam / l0 - 1; if (zl < z && zl > 0) tau += s * thickAt(zl); }
  const zc = lam / 911.75 - 1; if (zc < z && zc > 0) tau += .25 * max((1 + z) ** 1.5 - (1 + zc) ** 1.5, 0) * ((1 + z) / 4) ** 1.5;
  if (neutral > .01 && lam > 1215.67 * (1 + z)) tau += 4e5 * neutral * ((1 + z) / 7) ** 1.5 * 2.02e-8 / PI / (max(lam / (1215.67 * (1 + z)) - 1, 1e-4) + 2e-3);
  return exp(-min(tau, 60));
}
/** Seen from far with a camera that does not follow: redshift, and how neutral the gas still is there. */
export interface Afar { z: number; neutral: number }
/** `coarse`: places along a side for the integrals; the old program had 96. */
export function setUp(g: YoungRecord, coarse = 96, afar?: Afar): Young {
  const shift = afar?.z ?? 0;
  const id = BigInt(g.id), seed = Number(id % (1n << 28n)), Rd = g.re / 1.68, c = clumps(g), h = (l: number) => hash01(id, l), bulge = clamp(.04 + .28 * g.settled * clamp(log10(g.Ms) - 9.6, 0, 1.2) + .75 * g.quiet, 0, .9), arms = g.arms ? h(70) < .7 ? 2 : 3 : 0, sg = .95 + .35 * g.clumpy + .75 * (1 - g.settled), gas = g.mu * g.Ms;
  const col = 1.36 * 1.6726e-24 * 1.9e21 / 1.989e33 * 3.0857e21 ** 2, logz = metals(g.Ms, g.z), thick = .4 * Math.LN10 * gas / col * 10 ** logz, kap = RED.map(l => thick * line(l / (1 + shift), WAVE, K) / line(RED[1], WAVE, K)) as Triple, av0 = thick / (4 * PI * Rd * Rd), bury = av0 / (av0 + 25) * g.settled ** 2;
  const p = [Rd, g.thick, g.settled, arms, Math.tan((12 + 14 * h(71)) * PI / 180), .5 * g.bar, bulge, max(.35 * Rd, .15), .55 + .4 * h(72), g.clumpy, sg * (1 - .4 * bury), 2 * PI * h(73), bury], nrm = norms(p, c, seed, coarse, 5.5 * Rd);
  const [old0, young, nuc] = spectrum(g, 0), bare = population(.01, logz, null, 0), m0 = population(.1, logz, null, 0, -1e7), birth = K.map(k => 10 ** (-.4 * .6 * g.auv / line(.15, WAVE, K) * k)), stars0 = bare.map(v => g.sfr * 1e7 * v), mid0 = m0.map(v => g.sfr * .9e8 * v * (100 / 90));
  const old = old0.map((v, i) => max(v - mid0[i]!, .05 * v)), stars = stars0.map((v, i) => v * birth[i]!), neb = young.map((v, i) => (v - stars0[i]!) * birth[i]!), mid = mid0.map((v, i) => v * sqrt(birth[i]!)), share = c.reduce((s, q) => s + q[4]!, 0), rgb = (v: Light, gas = true) => { const q = afar && gas ? v.map((x, i) => x * through(WAVE[i]! * (1 + shift), shift, afar.neutral)) : v; return filmRgb(l => l < WAVE[0]! || l > WAVE[W - 1]! ? 0 : line(l, WAVE, q), shift); }, by = (v: Triple, k: number): Triple => [v[0] * k, v[1] * k, v[2] * k], lit = rgb(stars.map((v, i) => v * .65 + mid[i]!));
  const E = [rgb(old), by(lit, 1 - share), rgb(neb), by(lit, share)], J0 = [0, 1, 2].map(a => E.reduce((s, e) => s + e[a]!, 0) / (4 * PI * Rd * Rd) * .25 / (1 + 1.5 * kap[a]! / (4 * PI * Rd * Rd))) as Triple;
  return { p, c, seed, nrm, E, kap, J0, Rd, stars: by(rgb(stars), .35), nuc: rgb(nuc, false) };
}
/** Young star clusters as points: place, kpc, and share of their light; numbers fall as one over the light squared. */
export function clusters(g: YoungRecord, s: Young, n = 900): number[][] {
  const id = BigInt(g.id), share = s.c.reduce((a, q) => a + q[4]!, 0), cum: number[] = []; s.c.reduce((a, q) => { cum.push(a + q[4]!); return a + q[4]!; }, 0); const most = min(share * 1.5, .9), flat = 1 - .85 * s.p[12]!, m = s.p[3]!;
  const all = Array.from({ length: n }, (_, i) => {
    const one = ((id * 31n & M64) + BigInt(i) * 7919n) & M64, u = hash01(one, 80), L = min(hash01(one, 91) ** -.95, n / 12);
    if (u < most) { let k = cum.findIndex(v => v / share >= u / most); if (k < 0) k = cum.length - 1; const q = s.c[k]!; return [q[0]! + normal(one, 81) * q[3]! * .8, q[1]! + normal(one, 82) * q[3]! * .8, q[2]! * flat + normal(one, 83) * q[3]! * .8 * flat, L]; }
    const R = s.Rd * -log(hash01(one, 85) * hash01(one, 86)) * .75; let ph = 2 * PI * hash01(one, 87); if (m > 0) ph = floor(hash01(one, 88) * m) * 2 * PI / m + s.p[11]! + log(R / s.Rd + .12) / s.p[4]! + .35 * normal(one, 89) / sqrt(m);
    return [R * cos(ph), R * sin(ph), .25 * s.p[1]! * s.Rd * normal(one, 90), L];
  }), sum = all.reduce((a, q) => a + q[3]!, 0); return all.map(q => [q[0]!, q[1]!, q[2]!, q[3]! / sum]);
}
