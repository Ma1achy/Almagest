/**
 * Ring systems: depth, brightness of the stones and dust against radius, from a table of measured features plus a seed. Lengths in the planet's radii. A port, line by
 * line, of ringmodel.py on cloud/ringed-giants; tests/unit/rings.test.ts holds its numbers. Saturn's edges and gaps are the PDS and Cassini tables (SECONDHAND) or
 * PRIOR, as docs/objects/ringed-giants.md there says; the fine structure is seeded.
 */
import { Dice } from '../giants/dice';

/** Wavelengths of every spectrum here, um. */
export const LAM = [.40, .44, .48, .52, .56, .60, .64, .69] as const, L = LAM.length;
/** A flat sheet on an even grid of radius. `tau`: depth square to it; `w`: what its stones send back, LAM after LAM for each radius; `dust`: share of the depth in fine dust. */
export interface Sheet { r0: number; dr: number; tau: Float64Array; w: Float64Array; dust: Float64Array; /** Of a sheet that is no sheet but a thick cloud of dust: the least cosine it is seen at. */ thick: number; /** How far its clumps lean: seen more along them than across. */ wake?: Float64Array; wDust: number[] }
/** What goes round the ring besides: 0 nothing, 1 kinks and strands of a thin dusty ring, 2 an oval ring, 3 arcs, 4 debris drawn out by its orbits, 5 as 1, but without what is Saturn's own near by (ring-form.wgsl). */
export type Kind = 0 | 1 | 2 | 3 | 4 | 5;
export interface Rings { name: string; km: number; sheets: Sheet[]; kind: Kind; par: number[]; /** Law of the stones: light by the angle from straight back, to this power, and a surge at none. */ power: number; surge: number }

const line = (a: number, b: number, n: number) => Float64Array.from({ length: n }, (_, i) => i === n - 1 ? b : a + i * ((b - a) / (n - 1)));
export function interp(x: number, at: readonly number[], v: readonly number[]): number {
  if (x <= at[0]!) return v[0]!;
  const n = at.length;
  if (x >= at[n - 1]!) return v[n - 1]!;
  let i = 1; while (at[i]! < x) i++;
  if (at[i] === x) return v[i]!;
  return v[i - 1]! + (v[i]! - v[i - 1]!) / (at[i]! - at[i - 1]!) * (x - at[i - 1]!);
}
const hash = (j: number, s: number) => { let n = Math.imul(j, 374761393) + Math.imul(s, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295 * 2 - 1; };
/** Noise along a line with smooth joins, no mean and nearly unit spread. */
export function noise(x: number, seed: number, octaves: number, gain: number): number {
  let s = 0, f = 1, a = 1;
  for (let k = 0; k < octaves; k++) {
    const y = x * f + 17.3 * k, j = Math.floor(y); let t = y - j; t = t * t * t * (t * (6 * t - 15) + 10);
    s += a * (hash(j, seed + k * 101) * (1 - t) + hash(j + 1, seed + k * 101) * t); f *= 2.03; a *= gain;
  }
  return gain < 1 ? s * 1.9 * Math.sqrt(1 - gain * gain) / Math.sqrt(1 - gain ** (2 * octaves)) : s * 1.9 / Math.sqrt(octaves);
}
export const step = (x: number, a: number, w: number) => .5 * (1 + Math.tanh((x - a) / w));
const TINT = [.40, .46, .52, .58, .64, .70], tint = (...v: number[]) => LAM.map(l => interp(l, TINT, v)), sq = (x: number) => x * x, clip = (x: number, a: number, b = Infinity) => Math.min(Math.max(x, a), b);
const ICE_B = tint(.50, .68, .82, .93, 1, 1.02), ICE_A = tint(.60, .76, .87, .95, 1, 1.02), DIM = tint(.62, .74, .85, .94, 1, 1.04), ONES = LAM.map(() => 1);
const columns = (...p: readonly (readonly [number, number])[]) => { const at = p.map(q => q[0]), v = p.map(q => q[1]); return (x: number) => interp(x, at, v); };

/** D, C, B, Cassini's division, A and F 1.2 km apart, then G and E. */
export function saturn(seed = 7, n = 65536): Rings {
  const R = 60268, km = line(66900, 141500, n), tau = new Float64Array(n), w = new Float64Array(n * L), dust = new Float64Array(n), wake = new Float64Array(n);
  const slow = columns([74491, .045], [77500, .07], [80500, .09], [83000, .06], [86000, .085], [89000, .10], [90500, .10], [91975, .24]), ramp = columns([120900, 0], [122050, .10]), flat = columns([122050, .72], [122600, 1], [123700, .90], [124500, .66], [126500, .48], [130500, .43], [133400, .52], [135000, .56], [136770, .62]);
  const own = columns([66900, .25], [74491, .26], [83000, .29], [90500, .33], [91900, .50], [93000, .74], [99000, .82], [104500, .86], [117450, .84], [117550, .44], [120500, .46], [122000, .62], [122700, .72], [133000, .73], [136770, .74], [141500, .60]);
  const PLATEAUS = [[76265, 90, .16], [77160, 170, .30], [79265, 200, .28], [82040, 210, .30], [84750, 190, .42], [85700, 170, .38], [86440, 140, .34], [88400, 110, .40], [89190, 170, .40], [89850, 130, .42], [90500, 90, .38]] as const, NARROW = [[77750, 77920, 77883, 12, 1.1], [87342, 87610, 87510, 32, 1.4], [88702, 88732, 88716, 8, 1], [90200, 90222, 0, 0, 0]] as const;
  const GAPS = [[117500, 117932], [118188, 118283], [118597, 118630], [118931, 118969], [119403, 119407], [119848, 120086], [120231, 120246], [120305, 120318]] as const;
  // Trains of waves outward from their resonances: place, scale of the wavelength km2, strength, reach km. Their crests narrow outward.
  const WAVES = [[125270, 5200, .30, 260], [130700, 5200, .34, 260], [132300, 7600, .55, 330], [134260, 5400, .36, 230], [131900, -6000, .22, 260], [128950, 2400, .2, 120], [130450, 2300, .2, 110], [131590, 2300, .2, 110], [132720, 2300, .22, 110], [133200, 2200, .2, 100], [134680, 2200, .24, 100], [135130, 2200, .24, 100], [135550, 2200, .25, 100], [135900, 2200, .26, 90], [136190, 2200, .26, 90], [136420, 2100, .24, 70]] as const;
  for (let i = 0; i < n; i++) {
    const x = km[i]!, box = (a: number, b: number, v = 6) => step(x, a, v) * step(-x, -b, v), N = (s: number, k: number, oc = 5, g = .7) => noise(x / s, seed + k, oc, g), hill = (a: number, v: number) => Math.exp(-sq((x - a) / v)), m = (a: number, v = 60) => step(x, a, v);
    let t = 0;
    t += box(66900, 74491) * clip(2e-4 * Math.exp((x - 71000) / 2200) * Math.exp(.5 * N(900, 1)), 0, 2e-3) + 1e-3 * hill(71710, 60) + 8e-4 * hill(67580, 25);
    let c = slow(x) * Math.exp(.16 * N(1300, 2, 7, .75)); const grain = .12 * N(60, 3);
    for (const [a, v, d] of PLATEAUS) { const p = box(a - v / 2 - 20, a + v / 2 + 20, 14); c = c * (1 - p) + p * d * (1 + grain) + p * .10 * (hill(a - v / 2, 22) + hill(a + v / 2, 22)); }
    for (const [a, b, rl, wd, d] of NARROW) { c *= 1 - box(a, b, 4); if (d) c += d * box(rl - wd, rl + wd, 3); }
    t += c * box(74491, 91975, 25);
    // B: four regions; the second flips between two states, the third is almost opaque.
    const b1 = 1.25 * Math.exp(.20 * N(900, 4, 7, .8)) + .35 * hill(92500, 180), b2 = 1.35 + 2.3 * step(N(620, 5, 6, .7), .05, .35) + .3 * N(110, 6), b3 = 4.6 + .9 * N(420, 7) + .4 * N(60, 8), b4 = 2.7 * Math.exp(.33 * N(820, 9, 7, .75));
    t += Math.max(b1 * (1 - m(99000)) + b2 * m(99000) * (1 - m(104500, 120)) + b3 * m(104500, 120) * (1 - m(110000, 200)) + b4 * m(110000, 200), .6) * box(91975, 117500, 8);
    let d = .085 * Math.exp(.35 * N(330, 10)) + .10 * box(118640, 118920, 25) + .13 * box(119000, 119390, 40) + .06 * box(120320, 120900, 60) + ramp(x);
    for (const [a, b] of GAPS) d *= 1 - .995 * box(a, b, 4);
    t += d * box(117500, 122050, 5) + .55 * box(117806, 117830, 4) + .08 * box(119990, 120035, 5);
    let a = flat(x) * Math.exp(.055 * N(700, 11, 7, .85)), wave = 1;
    for (const [at, S, A, D] of WAVES) { const y = (x - at) * Math.sign(S); if (y > 0) wave *= 1 + A * 1.8 * (Math.exp(1.1 * Math.cos(Math.PI * y * y / Math.abs(S) - 1)) / 1.33 - .95) * clip(y / 25, 0, 1) * Math.exp(-sq(y / D)); }
    a *= Math.max(wave, .15); a *= 1 - box(133423, 133745, 5); a *= 1 - box(136487, 136522, 3); t += a * box(122050, 136770, 5);
    const enc = .012 * hill(133584, 9) + .006 * hill(133484, 9) + .005 * hill(133700, 10); t += enc;
    t += 2.5e-4 * box(136770, 139400, 200) + .0010 * hill(137630, 60);
    t += .24 * hill(140220, 14) + .030 * hill(140220, 130) + .035 * hill(140060, 16) + .022 * hill(140390, 18);
    dust[i] = x > 139800 ? .75 : clip(box(60000, 74491) + box(136800, 142000) + (enc > 1e-4 ? box(133423, 133745) * .9 : 0) + .02, 0, .97);
    const fine = N(240, 12, 7, .8), bw = .6 * noise(x / 700, seed + 13, 7, .82) + .4 * fine, stone = 1 - (1 - own(x)) * Math.exp(-.42 * bw * box(92000, 117500, 400) - .07 * fine * box(122050, 136770) - .10 * fine * (1 - box(91900, 200000)));
    const mix = box(92000, 117500, 900), dim = clip(box(60000, 91500, 500) + box(117500, 122000, 300), 0, 1);
    for (let l = 0; l < L; l++) w[i * L + l] = clip(stone * ((ICE_B[l]! * mix + ICE_A[l]! * (1 - mix)) * (1 - dim) + DIM[l]! * dim), 0, .97);
    wake[i] = .85 * box(123500, 132500, 1500) + .3 * box(133000, 136700, 500) + .12 * box(92000, 99500, 800);
    tau[i] = t;
  }
  const r = line(2.55, 8.2, 4096);
  const main: Sheet = { r0: km[0]! / R, dr: (km[1]! - km[0]!) / R, tau, w, dust, thick: 0, wake, wDust: ONES };
  const far: Sheet = { r0: r[0]!, dr: r[1]! - r[0]!, tau: r.map(x => 4e-6 * step(x, 2.755, .004) * Math.exp(-Math.max(x - 2.775, 0) / .055) * step(x, 2.72, .01) + 5e-6 * (x < 3.95 ? (Math.max(x, 1) / 3.95) ** 15 : (x / 3.95) ** -7)), w: new Float64Array(4096 * L).fill(.5), dust: new Float64Array(4096).fill(1), thick: .05, wDust: tint(1, .98, .95, .92, .90, .88) };
  return { name: 'saturn', km: R, sheets: [main, far], kind: 1, par: [140220 / R, 400 / R, 0, 0], power: 3.09, surge: .5 };
}

type Line = readonly [km: number, wide: number, tau: number, dust: number];
/** Narrow rings between two radii, km, and faint broad ones behind them. */
function lines(R: number, rows: readonly Line[], n: number, lo: number, hi: number, w0: number[], background: readonly (readonly [number, number, number])[]): Sheet {
  const km = line(lo, hi, n), tau = new Float64Array(n), dust = new Float64Array(n), w = new Float64Array(n * L);
  for (let i = 0; i < n; i++) {
    let t = 0, d = 0; const x = km[i]!;
    for (const [a, wide, depth, du] of rows) { const k = Math.exp(-(Math.abs((x - a) / (wide / 2)) ** 8) * Math.log(2)); t += depth * k; d += depth * du * k; }
    for (const [a, b, depth] of background) { const k = step(x, a, 60) * step(-x, -b, 60); t += depth * k; d += depth * k * .7; }
    tau[i] = t; dust[i] = t > 0 ? d / Math.max(t, 1e-30) : 0; w.set(w0, i * L);
  }
  return { r0: lo / R, dr: (km[1]! - km[0]!) / R, tau, w, dust, thick: 0, wDust: ONES };
}
const URANUS: readonly Line[] = [[41837, 1.6, .3, 0], [42234, 2, .45, 0], [42571, 2.4, .3, 0], [44718, 7.4, .38, 0], [45661, 8, .30, 0], [47176, 1.7, .35, 0], [47200, 42, .02, .1], [47627, 2.2, 1.4, 0], [48300, 4.8, .45, 0], [48294, 12, .02, .1], [50024, 2.2, .12, .8], [51149, 58, 1.35, 0]];
/** Ten narrow rings as dark as charcoal. The outer one is an oval, wide and thin at one end. */
export function uranus(n = 131072): Rings {
  const R = 25559;
  return { name: 'uranus', km: R, sheets: [lines(R, URANUS, n, 41000, 51600, tint(.92, .95, .98, 1, 1.02, 1.03).map(x => .055 * x), [[37000, 41350, 1.5e-4], [43000, 43700, 2e-5]])], kind: 2, par: [51149 / R, .00794, 38 / 58, 60 / R], power: 2.6, surge: .5 };
}
/** Two thin rings of dust, two faint broad ones, and the arcs. */
export function neptune(n = 131072): Rings {
  const R = 24764, s = lines(R, [[62933, 26, .0045, .4], [53200, 110, .0032, .5], [57200, 100, .0009, .5]], n, 40700, 63600, tint(.85, .9, .95, 1, 1.05, 1.08).map(x => .06 * x), [[40900, 42900, 8e-5], [53250, 57200, 8e-5]]);
  s.wDust = tint(.55, .62, .70, .78, .84, .88);
  return { name: 'neptune', km: R, sheets: [s], kind: 3, par: [62933 / R, 40 / R, 0, 0], power: 2.6, surge: .5 };
}
/** Rock round a warm planet, inside the limit where its pull lets no moon grow. THEORETICAL (Schlichting and Chang 2011). */
export function rock(seed = 11, n = 32768): Rings {
  const r = line(1.28, 2.42, n), D = columns([1.28, 0], [1.34, .05], [1.42, .16], [1.55, .28], [1.60, 1], [1.78, 1.7], [1.92, 1.2], [1.93, .02], [1.955, .03], [1.96, .7], [2.1, .55], [2.28, .42], [2.36, .3], [2.42, 0]), T = tint(.50, .64, .78, .90, 1, 1.05), w = new Float64Array(n * L);
  const tau = r.map(x => D(x) * Math.exp(.34 * noise(x / .05, seed, 8, .8) + .12 * noise(x / .006, seed + 1, 5, .8)) * (1 - .97 * step(x, 2.205, .0008) * step(-x, -2.216, .0008)) * (1 - .9 * step(x, 1.502, .001) * step(-x, -1.51, .001)));
  r.forEach((x, i) => { const a = .40 + .05 * noise(x / .08, seed + 2, 6, .75); for (let l = 0; l < L; l++) w[i * L + l] = a * T[l]!; });
  return { name: 'rock', km: 6900, sheets: [{ r0: r[0]!, dr: r[1]! - r[0]!, tau, w, dust: new Float64Array(n).fill(.05), thick: 0, wDust: tint(.7, .8, .88, .94, 1, 1.02) }], kind: 0, par: [0, 0, 0, 0], power: 2.8, surge: .5 };
}
/** A moon torn apart some hundred orbits ago: its mean depth here, clumps and arcs in the shader (kind 4). THEORETICAL. */
export function young(seed = 5, n = 32768): Rings {
  const r = line(1.25, 3.1, n), D = columns([1.25, 0], [1.4, .05], [1.6, .25], [1.85, .55], [2, .75], [2.2, .5], [2.5, .24], [2.8, .08], [3.1, 0]), T = tint(.62, .74, .85, .93, 1, 1.02), w = new Float64Array(n * L);
  r.forEach((x, i) => { const a = .62 + .08 * noise(x / .1, seed + 2, 6, .75); for (let l = 0; l < L; l++) w[i * L + l] = a * T[l]!; });
  return { name: 'young', km: 60268, sheets: [{ r0: r[0]!, dr: r[1]! - r[0]!, tau: r.map(x => D(x) * Math.exp(.25 * noise(x / .07, seed, 7, .8))), w, dust: new Float64Array(n).fill(.22), thick: 0, wDust: tint(.75, .82, .9, .95, 1, 1) }], kind: 4, par: [0, 0, 0, 0], power: 3.09, surge: .5 };
}
/** Rings to .6 au with a clean gap at .4 au and tens of bands, after the reading of J1407b by Kenworthy and Mamajek 2015. THEORETICAL. Radii in those of Jupiter. */
export function wide(seed = 3, n = 65536): Rings {
  const r = line(2.1, 1256, n), g = new Dice(seed), many = (k: number, a: number, b: number) => Array.from({ length: k }, () => g.between(a, b)), first = many(16, -.06, .06), tau = new Float64Array(n), hue = new Float64Array(n), w = new Float64Array(n * L);
  const e = [...first.map((x, i) => 2.3 * (40 / 2.3) ** (i / 15) * Math.exp(x)), ...many(42, 45, 1250).sort((a, b) => a - b), 1256], DARK = tint(.34, .50, .67, .84, 1, 1.08), ICY = tint(.74, .84, .91, .96, 1, 1.01);
  for (let k = 0; k + 1 < e.length; k++) {
    const a = e[k]!, b = e[k + 1]!, s = .02 + a * .0008, deep = Math.exp(-1 + 1.35 * g.normal()), dye = g.normal();
    for (let i = 0; i < n; i++) { const m = step(r[i]!, a, s) - step(r[i]!, b, s); tau[i]! += deep * m; hue[i]! += dye * m; }
  }
  r.forEach((x, i) => {
    let t = tau[i]! * Math.exp(.35 * noise(x / 26, seed, 8, .8) + .25 * noise(Math.log(x) * 40, seed + 5, 7, .8)) * (1 - .998 * step(x, 838, .8) * step(-x, -871, .8));
    for (const q of [118, 236, 402, 575, 1043]) { const h = q * .011; t *= 1 - .985 * step(x, q - h, .3) * step(-x, -q - h, .3); }
    tau[i] = Math.min(t, 5) * step(-x, -1250, 1.5);
    const a = clip(.60 + .09 * hue[i]! + .05 * noise(x / 90, seed + 9, 5, .6) + .055 * noise(Math.log(x) * 50, seed + 21, 9, .86), .3, .85), q = clip(1.1 * x / 1256 + .22 * hue[i]!, 0, 1); for (let l = 0; l < L; l++) w[i * L + l] = a * (DARK[l]! * (1 - q) + ICY[l]! * q);
  });
  return { name: 'wide', km: 71492, sheets: [{ r0: r[0]!, dr: r[1]! - r[0]!, tau, w, dust: new Float64Array(n).fill(.12), thick: 0, wDust: tint(.6, .7, .8, .88, .95, 1) }], kind: 0, par: [0, 0, 0, 0], power: 2.6, surge: .5 };
}
