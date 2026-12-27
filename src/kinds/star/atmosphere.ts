import { photosphere, type Photosphere } from './sun/photosphere';
import type { Inventory } from '../../universe/elements';
/**
 * Light that leaves a star's surface by wavelength and angle, from its temperature, gravity and metals: the solver of cloud/stars-look-3 (stars-close/atmosphere.py), line by line.
 * A flat layer in balance under its own weight, with the study's opacities and a scaled law of temperature with depth. Its own list of limits holds here too: no departure from local
 * balance, metals as one giver of electrons, lines as smooth curves, no molecules but those listed; for O stars wrong by up to tens of per cent. cgs units; wavelengths in um.
 */
import { atOnce } from '../../makers/galaxy/slices';

const H = 6.62607015e-27, C = 2.99792458e10, KB = 1.380649e-16, SB = 5.670374e-5, MP = 1.67262192e-24, SIGMA_T = 6.6524587e-25;
const { exp, log, sqrt, min, max, abs, expm1, PI } = Math, clamp = (x: number, a: number, b: number) => min(max(x, a), b);
const geom = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => i === 0 ? a : i === n - 1 ? b : 10 ** (Math.log10(a) + (Math.log10(b) - Math.log10(a)) * i / (n - 1)));
export const LAM: readonly number[] = [...geom(.03, .09, 14), ...geom(.0911, .36, 50), ...geom(.365, 1, 90), ...geom(1, 5.5, 70).slice(1), ...geom(5.6, 40, 26)];
export const MU: readonly number[] = [.02, .06, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1];
const TAU = Array.from({ length: 90 }, (_, i) => 10 ** (-6 + 8 * i / 89)), NU = LAM.map(l => C / (l * 1e-4)), ND = TAU.length, NL = LAM.length;
const FF_LONG = [[0, 0, 0, 0, 0, 0], [2483.3460, 285.8270, -2054.2910, 2827.7760, -1341.5370, 208.9520], [-3449.8890, -1158.3820, 8746.5230, -11485.6320, 5303.6090, -812.9390],
  [2200.0400, 2427.7190, -13651.1050, 16755.5240, -7510.4940, 1132.7380], [-696.2710, -1841.4000, 8624.9700, -10051.5300, 4400.0670, -655.0200], [88.2830, 444.5170, -1863.8640, 2095.2880, -901.7880, 132.9850]];
const FF_SHORT = [[518.1021, -734.8666, 1021.1775, -479.0721, 93.1373, -6.4285], [473.2636, 1443.4137, -1977.3395, 922.3575, -178.9275, 12.3600], [-482.2089, -737.1616, 1096.8827, -521.1341, 101.7963, -7.0571], [115.5291, 169.6374, -245.6490, 114.2430, -21.9972, 1.5097]];
const BF = [152.519, 49.534, -118.858, 92.536, -34.194, 4.982];
const planck = (nu: number, t: number) => 2 * H * nu ** 3 / C ** 2 / expm1(min(H * nu / (KB * t), 700));

/** H-, cm2 per neutral hydrogen atom per unit electron pressure (John 1988). */
function hMinus(lam: number, t: number): number {
  const x = max(1 / lam - 1 / 1.6419, 0), th = 5040 / t, alpha = 1.439e4;
  let s = 0; BF.forEach((c, n) => { s += c * x ** (n / 2); });
  const bf = .750 * t ** -2.5 * exp(min(alpha / 1.6419 / t, 200)) * -expm1(-alpha / lam / t) * max(1e-18 * lam ** 3 * x ** 1.5 * s, 0);
  const tab = lam > .3645 ? FF_LONG : FF_SHORT, l = lam > .3645 ? lam : clamp(lam, .1823, .3645); let ff = 0;
  tab.forEach(([a, b, c, d, e, f], n) => { ff += th ** ((n + 2) / 2) * (l * l * a! + b! + c! / l + d! / l ** 2 + e! / l ** 3 + f! / l ** 4); });
  return bf + max(1e-29 * ff, 0);
}
const saha = (t: number, chi: number, g2: number) => .6665 * t ** 2.5 * g2 * exp(-min(chi / (8.617333e-5 * t), 600));
interface Gas { pe: number; n0: number; xh: number; h2: number; he1: number; he2: number; ne: number }
function gasAt(t: number, pg: number, mix: Photosphere): Gas {
  const A_HE = mix.helium;
  let pe = pg * 1e-3, xh = 0, he1 = 0, he2 = 0, h2 = 0, ne = 0; const k2 = 10 ** (12.533 - 4.9251 * 5040 / t + .0562 * (5040 / t) ** 2 - .0033 * (5040 / t) ** 3), S = saha(t, 13.598, 1), S1 = saha(t, 24.587, 4), S2 = saha(t, 54.42, 1);
  const donors = [[5, mix.sodium, 1], [7.7, mix.metals, 2], [11.3, mix.carbon, 2]].map(([chi, ab, g]) => [saha(t, chi!, g!), ab!] as const);
  for (let i = 0; i < 80; i++) {
    const sh = S / pe, sh1 = S1 / pe, sh2 = S2 / pe; xh = sh / (1 + sh); he1 = sh1 / (1 + sh1 + sh1 * sh2); he2 = he1 * sh2;
    const r = pg / (1 + A_HE) * (1 - xh) ** 2 / max(k2, 1e-30); h2 = r < 1e-8 ? r : (1 + 4 * r - sqrt(1 + 8 * r)) / (8 * r);
    ne = xh + A_HE * (he1 + 2 * he2); for (const [q, ab] of donors) { const s = q / pe; ne += ab * s / (1 + s); } ne += 1e-14;
    pe = sqrt(pe * (pg * ne / (1 + A_HE + ne - h2)));
  }
  return { pe, n0: max(1 - xh - 2 * h2, 1e-12), xh, h2, he1, he2, ne };
}
type Band = readonly [centre: number, reach: number, strength: number];
const TIO: Band[] = [[.4761, .02, .35], [.4954, .02, .6], [.5167, .025, .8], [.5448, .03, .8], [.5847, .03, .8], [.6158, .035, 1.3], [.6651, .03, 1.2], [.7053, .04, 1.6], [.7589, .035, 1.3], [.8432, .04, .8], [.8859, .04, .6]];
const H2O: Band[] = [[.94, .02, .05], [1.13, .035, .25], [1.39, .06, 1], [1.87, .10, 2], [2.7, .25, 4], [6.3, 1.2, 4], [22, 9, 1]], CH4: Band[] = [[1.15, .03, .3], [1.38, .05, .4], [1.67, .06, 1.6], [2.30, .13, 16], [3.3, .22, 12], [7.7, .8, 8]];
const gauss = (l: number, b: readonly Band[]) => b.reduce((s, [c, w, a]) => s + a * exp(-.5 * ((l - c) / w) ** 2), 0);
const TIO_AT = LAM.map(l => TIO.reduce((s, [head, reach, a]) => s + a * (l >= head ? exp(-max(l - head, 0) / reach) : exp(min(l - head, 0) / .002)), 0)), H2O_AT = LAM.map(l => gauss(l, H2O) + .0015 + .03 * +(l > 4.5)), CH4_AT = LAM.map(l => gauss(l, CH4)), PAIR_AT = LAM.map(l => gauss(l, [[2.4, .35, 1], [1.2, .12, .02]]) + (l > 4.5 ? 6 * (l / 17) ** -.5 : 0));
// source: atmosphere.py, hydrogen and singly ionized helium, seven levels each
function thermal(t: number) {
  const population: number[] = [];
  for (const charge of [1, 2]) for (let n = 1; n < 8; n++) {
    population.push(exp(-min(13.598 * charge ** 2 * (1 - 1 / n ** 2) / (8.617333e-5 * t), 600)));
  }
  return { population, minus: LAM.map(l => hMinus(l, t)), emission: NU.map(nu => -expm1(-min(H * nu / (KB * t), 600))) };
}

function crossSections(l: number) {
  const levels = [];
  for (const charge of [1, 2]) for (let n = 1; n < 8; n++) {
    const edge = .0911753 * n * n / charge ** 2;
    if (l < edge) levels.push({ n, index: (charge - 1) * 7 + n - 1, area: 7.91e-18 * n / charge ** 2 * (l / edge) ** 3 });
  }
  const alkali = [[.589, .035], [.768, .045]].map(([centre, width]) => ({
    scale: (1 + ((l - centre!) / width!) ** 2) ** 1.5, strength: exp(-(((l - centre!) / .18) ** 2)),
  }));
  const veil = 2.2e-25 * exp(-(max(l, .1) - .40) / .055) * +(l < .6) * min(1, exp(min((l - .12) / .03, 1))) + 1.5e-26 * exp(-max(l - .45, 0) / .15);
  return { levels, alkali, veil, iron: exp(-((log(l / .13) / .55) ** 2)) };
}
let sections: ReturnType<typeof crossSections>[] | undefined;
/** Total opacity, cm2 per hydrogen nucleus, at every wavelength for one depth. */
function opacity(t: number, pg: number, mix: Photosphere, cloud: number, out: Float64Array, at: number, depth: ReturnType<typeof thermal>): number {
  const z = mix.iron, A_HE = mix.helium;
  const { pe, n0, xh, h2, he1, he2, ne } = gasAt(t, pg, mix), nele = pe / (KB * t), sig = (x: number) => 1 / (1 + exp(min(x, 300)));
  const neut = 1 / (1 + (t / 9500) ** 8) / (1 + exp((1600 - t) / 150)), veils = (5777 / t) ** 1.5 * (1 + (4700 / t) ** 9 / (1 + (2700 / t) ** 8)) * (.6 + .4 * (pg / 1e5) ** .3), iron = 1.2e-25 * z * exp(-((log(t / 22000) / .6) ** 2));
  const tio = z ** 1.3 * 6e-23 * sig((t - 3150) / 190) / (1 + exp((2050 - t) / 120)), water = mix.oxygen ** .8 * 1.2e-23 * sig((t - 2700) / 260), methane = mix.carbonScale ** .8 * 2.5e-23 * sig((t - 1150) / 90), alk = mix.sodiumScale * min(pg / 1e6, 3) ** .8 * sig((t - 3000) / 300) / (1 + exp((700 - t) / 60)), prof = exp(-.5 * ((t - 1500) / 210) ** 2);
  const spectrum = sections ??= LAM.map(crossSections);
  const shielding = z ** .7 * neut, free = 3.692e8 * t ** -.5;
  for (let i = 0; i < NL; i++) {
    const l = LAM[i]!, nu = NU[i]!, un = depth.emission[i]!, line = spectrum[i]!;
    let k = depth.minus[i]! * pe * n0;
    for (const { n, index, area } of line.levels) {
      const fraction = index < 7 ? n0 : A_HE * he1;
      k += area * fraction * n * n * depth.population[index]! * un;
    }
    k += free * nu ** -3 * nele * (xh + A_HE * (he1 + 4 * he2)) * un;
    if (l < .0504) k += 7.4e-18 * (l / .0504) ** 2 * A_HE * (1 - min(he1 + he2, 1));
    k += min(shielding * line.veil, 4e-22) * veils;
    k += iron * line.iron + tio * TIO_AT[i]! + water * H2O_AT[i]! + methane * CH4_AT[i]!;
    for (const { scale, strength } of line.alkali) k += 1.2e-23 * alk / scale * strength;
    k += 9e-26 * (pg / 1e6) * (900 / t) * h2 ** 2 * PAIR_AT[i]!;
    if (cloud) k += cloud * 9e-24 * z * prof * min(1, (2 / l) ** 1.2 + .35 * exp(-(((l - 9.5) / 1.2) ** 2)));
    const u = max(l, .13); out[i * ND + at] = k + SIGMA_T * ne + 5.8e-29 * (n0 + 1.4 * h2) / u ** 4 * (1 + .02 / u ** 2);
  }
  return pe;
}
const WIDE = NU.map((_, i) => abs(i === 0 ? NU[1]! - NU[0]! : i === NL - 1 ? NU[i]! - NU[i - 1]! : (NU[i + 1]! - NU[i - 1]!) / 2));
const hopf = (tau: number) => .7104 - .1331 * exp(-3.4488 * tau), LT = TAU.map(log);
/** Integral of I mu dmu, for I in straight pieces between the angles and constant below the first. */
function overAngles(i: ArrayLike<number>, at: number): number {
  let s = i[at]! * MU[0]! ** 2 / 2;
  for (let k = 0; k < MU.length - 1; k++) { const a = MU[k]!, b = MU[k + 1]!, x = i[at + k]!, sl = (i[at + k + 1]! - x) / (b - a); s += (x - sl * a) * (b * b - a * a) / 2 + sl * (b ** 3 - a ** 3) / 3; }
  return s;
}
/** `light[lam * MU.length + mu]`: erg s-1 cm-2 Hz-1 sr-1; `raw`: how far the sum was from sigma T^4 before it was set to it. */
export interface Atmosphere { teff: number; light: Float64Array; raw: number }
export function atmosphere(teff: number, logg: number, input: number | Inventory = 0): Atmosphere {
  return atOnce(atmosphereSteps(teff, logg, input));
}
export function* atmosphereSteps(teff: number, logg: number, input: number | Inventory = 0): Generator<void, Atmosphere> {
  const mix = photosphere(input), MASS = MP * mix.massPerH;
  const z = mix.iron, g = 10 ** logg, cool = .03 + .17 * clamp((5200 - teff) / 1500, 0, 1), cloud = clamp((teff - 1150) / 250, 0, 1) * clamp((2500 - teff) / 300, 0, 1);
  const t = TAU.map(x => { let v = teff * (.75 * (x + hopf(x))) ** .25; if (teff < 8500) { if (x > 1.5) v = teff * (.75 * (1.5 + hopf(1.5))) ** .25 * max(x / 1.5, 1e-9) ** .12; v *= 1 - cool * min(z, 2) ** .3 * clamp(-Math.log10(x / .1) / 4, 0, 1); } return v; });
  let p = TAU.map(x => sqrt(g * x) * 30); const k = new Float64Array(NL * ND), kr = new Float64Array(ND);
  const db = new Float64Array(NL * ND); for (let i = 0; i < NL; i++) for (let j = 0; j < ND; j++) db[i * ND + j] = WIDE[i]! * max(planck(NU[i]!, t[j]! * 1.005) - planck(NU[i]!, t[j]! * .995), 1e-300);
  const depths = t.map(thermal);
  for (let it = 0; it < 14; it++) {
    yield;
    for (let j = 0; j < ND; j++) { opacity(t[j]!, p[j]!, mix, cloud, k, j, depths[j]!); let a = 0, b = 0; for (let i = 0; i < NL; i++) { const w = db[i * ND + j]!; a += w; b += w / k[i * ND + j]!; } kr[j] = a / b / MASS; }
    const y = TAU.map((x, j) => g * x / kr[j]!); let s = 0; const next = y.map((v, j) => { if (j) s += .5 * (v + y[j - 1]!) * (LT[j]! - LT[j - 1]!); return y[0]! + s; });
    if (max(...next.map((v, j) => abs(log(v / p[j]!)))) < 2e-3) { p = next; break; }
    p = p.map((v, j) => exp(.35 * log(v) + .65 * log(next[j]!)));
  }
  const light = new Float64Array(NL * MU.length), tl = new Float64Array(ND), s = new Float64Array(ND), flux: number[] = [];
  for (let i = 0; i < NL; i++) {
    let sum = 0, was = 0; for (let j = 0; j < ND; j++) { const y = k[i * ND + j]! / MASS / kr[j]! * TAU[j]!; if (j) sum += .5 * (y + was) * (LT[j]! - LT[j - 1]!); else sum = y; was = y; tl[j] = sum; s[j] = planck(NU[i]!, t[j]!); }
    MU.forEach((mu, m) => {
      let v = s[0]! * -expm1(-tl[0]! / mu); const e = (j: number) => exp(-min(tl[j]! / mu, 700));
      for (let j = 0; j < ND - 1; j++) { const dx = max((tl[j + 1]! - tl[j]!) / mu, 1e-30), a = s[j]!, b = s[j + 1]!, q = (b - a) / dx; v += dx < 1e-4 ? .5 * (a + b) * dx * e(j) : e(j) * (a + q) - e(j + 1) * (b + q); }
      light[i * MU.length + m] = v + s[ND - 1]! * e(ND - 1);
    });
    flux.push(2 * PI * overAngles(light, i * MU.length));
  }
  let raw = 0; for (let i = 0; i < NL - 1; i++) raw += .5 * (flux[i]! + flux[i + 1]!) * (NU[i]! - NU[i + 1]!);
  const whole = SB * teff ** 4; for (let i = 0; i < light.length; i++) light[i]! *= whole / raw;
  return { teff, light, raw: raw / whole - 1 };
}
