/**
 * What the surface of a magnetic star (star-sun.wgsl) is drawn from: its laws and its poles at a moment, line by line from cloud/stars-look-3 (stars-close/star.py: _period, _activity, _granules, _dark, at;
 * stars-look/look.py: Look). For stars whose outer layer boils, dwarfs above all. Where the laws come from is said there; "ours" there is a choice of the study.
 */
import type { V3 } from '../../../core/light/sunlight';
import { groupOf, mirrored, rand, starPairs, type Draw, type Pair, type StarBelts } from './sun-groups';

export interface SunStar { seed: number; /** K */ teff: number; /** log10 of cm s-2 */ logg: number; /** over the Sun's */ lum: number; radius: number; /** days a turn */ period: number }
export interface SunLaws extends StarBelts { /** G */ dipole: number; /** granules: size over the radius, spread of flux, life in hours */ gran: number; granRms: number; granLife: number; /** supergranule over the radius */ super: number; /** K */ tu: number; tp: number; /** radius, Mm */ mm: number; /** G */ bpeak: number; qnet: number }
const T_SUN = 5772, R_SUN = 6.957e10, G_SUN = 27420.840343944048, clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Days a layer of gas takes to turn over (Reiners et al. 2022, as the study has it). */
export const turnover = (lum: number, logg: number) => logg < 3.5 ? 60 : 12.3 / Math.sqrt(lum);

// source: cloud/stars-look-3 stars-close/star.py `_activity`, the dipole in gauss
export const dipoleGauss = (rossby: number, convective: number) => Math.min(5 * (Math.max(rossby, .13) / 2) ** -1.7, 500) * convective;
// source: cloud/stars-look-3 stars-close/star.py `_activity`, the share of the sphere under spots
export const spotShare = (logg: number, rossby: number, convective: number) => logg < 1.5 ? 0 : .25 * Math.min(1, (rossby / .21) ** -2.25) * convective;

export function sunLaws(s: SunStar): SunLaws {
  const edge = s.logg > 3.5 ? 8300 : 7000, convective = 1 - smooth(.88 * edge, 1.04 * edge, s.teff), rossby = s.period / turnover(s.lum, s.logg), g = 10 ** s.logg, x = clamp(s.teff, 2600, 6200);
  const gran = 10 ** (1.3210 * Math.log10(s.teff) - 1.0970 * s.logg + .0306) * 1e8 / (s.radius * R_SUN), tu = s.teff > 2600 ? (-3.58e-5 * x * x + .801 * x + 666.5) * s.teff / x : .94 * s.teff;
  return {
    teff: s.teff, period: s.period, rossby, convective, cover: spotShare(s.logg, rossby, convective), cycle: 4018 * Math.sqrt(s.period / 25.4), dipole: dipoleGauss(rossby, convective),
    gran, granRms: clamp(15 + 40 * Math.log10(s.teff / T_SUN) - 1.6 * (s.logg - 4.44), 1, 24) / 100 * convective, granLife: 420 * (G_SUN / g) * Math.sqrt(s.teff / T_SUN) / 3600, super: Math.min(30 / 1.35 * gran, .7),
    tu, tp: s.teff - .46 * (s.teff - tu), mm: s.radius * 695.7, bpeak: 3000, qnet: convective > .5 && s.logg > 2 ? 14 : 0,
  };
}
/** Radius of the source surface, past which the field stands upright. */
export const SOURCE = 2.5;
/** The dipole at a moment, G: it turns over with the cycle and leans .12 rad. */
export function dipoleAt(seed: number, day: number, w: SunLaws): V3 {
  const a = 2 * Math.PI * rand(seed, 88), m = .5 * w.dipole * Math.cos(Math.PI * (day / w.cycle - .4));
  return [m * Math.sin(.12) * Math.cos(a), m * Math.sin(.12) * Math.sin(a), m * Math.cos(.12)];
}
/** Temperature of the quiet surface, so that it carries what the spots hold back. The study then weighs the whole drawn sphere once more, which moves it by under 1 K; that step is left out. */
export function quietK(pairs: readonly Pair[], w: SunLaws): number {
  const share = (.72 ** (-2 / 3) - 1) / (.25 ** (-2 / 3) - 1), r4 = (T: number) => (T / w.teff) ** 4, area = pairs.reduce((a, p) => a + p.area, 0);
  return w.teff * (1 / Math.max(1 - area * (share * (1 - r4(w.tu)) + (1 - share) * (1 - r4(w.tp))), .3)) ** .25;
}
export interface SunNow { laws: SunLaws; pairs: Pair[]; /** G */ m: V3; /** K */ t0: number; /** place and strength with its sign, G R^2: groups first, then their images beyond the source surface */ poles: { at: V3; q: number }[] }
/** `chance(uid)` gives the numbers of one pair's group. */
export function sunAt(s: SunStar, day: number, chance: (uid: number) => Draw): SunNow {
  const laws = sunLaws(s), pairs = starPairs(s.seed, day, laws);
  return { laws, pairs, m: dipoleAt(s.seed, day, laws), t0: quietK(pairs, laws), poles: [...pairs.flatMap(p => groupOf(p, chance(p.uid))), ...mirrored(pairs, SOURCE)] };
}
