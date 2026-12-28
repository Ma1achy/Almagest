import { temperatureKFromLR } from '../../../core/physics/light/stellar';
import { lightSpeedMS } from '../../../core/physics/constants';
// source: Cummings et al. 2018 (WD); Mestel cooling; Renzo et al. 2019 (86% unbound); 8/20 Msun ESTIMATE
import * as det from '../../../core/math/det';
import { clamp } from '../chance';
import { life } from '../bodies';
import { compactOf, crustHeat, spinOf } from './compact';
import { lobe } from '../../../core/physics/orbits/roche';
import { kepler3, gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { SUN_KG, SUN_M, type Body } from '../record';

const pow = det.pow, NEUTRON = 8, HOLE = 20, MOST = 150;
export interface Gone { kind: 'white dwarf' | 'neutron star' | 'black hole';   born: number; /** Gyr since its end. */ since: number }
export const BORN: readonly number[] = Array.from({ length: 256 }, (_, i) => Number((.5 * det.exp(i / 255 * 5.703782474656201)).toPrecision(4)));
export const oldest = (gyr: number) => clamp(pow(10 / Math.max(gyr, 1e-3), .4), .5, 100);
// source: Kroupa 2001
const born = (m: number) => m < .5 ? pow(m, -1.3) : .5 * pow(m, -2.3);
export const company = (m: number) => clamp(.46 * pow(m, .45), .2, .9);
// source: Toonen et al. 2017 (WD); BH share ESTIMATE
const lasts = (m: number) => m < NEUTRON ? .6 : m < HOLE ? .14 : .5;
function ladder(from: number, count: (m: number) => number): { m: number[]; sum: number[] } {
  const n = 48, step = det.log(MOST / from) / n, m = [from], sum = [0];
  for (let i = 0; i < n; i++) { const x = from * det.exp((i + .5) * step); m.push(from * det.exp((i + 1) * step)); sum.push(sum[i]! + count(x) * x * step); }
  return { m, sum };
}
const pick = ({ m, sum }: ReturnType<typeof ladder>, u: number) => { const t = u * sum.at(-1)!; let i = 1; while (i < sum.length - 1 && sum[i]! < t) i++; return m[i - 1]! + (m[i]! - m[i - 1]!) * clamp((t - sum[i - 1]!) / Math.max(sum[i]! - sum[i - 1]!, 1e-300), 0, 1); };
export function widowed(mass: number, gyr: number): { share: number; birth(u: number): number } {
  const l = ladder(Math.max(oldest(gyr), mass), m => born(m) * company(m) * lasts(m) / (.88 * m)), dead = l.sum.at(-1)!;
  return { share: dead / (dead + born(mass) * company(mass)), birth: u => pick(l, u) };
}
export const FAINTEST = .35;
export function lone(gyr: number): { each: number; birth(u: number): number } {
  const top = oldest(gyr), l = ladder(top, m => born(m) * (1 - .5 * company(m) * lasts(m))), low = Math.min(FAINTEST, .7 * top); let alive = 0;
  for (let i = 0, n = 48, step = det.log(top / low) / n; i < n; i++) { const m = low * det.exp((i + .5) * step); alive += born(m) * m * step; }
  return { each: l.sum.at(-1)! / alive, birth: u => pick(l, u) };
}
export function left(m: number, metals: number, u = .5): number {
  if (m < NEUTRON) return Math.min(1.35, m < 2.85 ? .08 * m + .489 : m < 3.6 ? .187 * m + .184 : .107 * m + .471);
  if (m < HOLE) return 1.2 + .4 * u;
  // source: ESTIMATE, lower metallicity yields heavier black holes
  return clamp(.35 * m * det.pow10(-.3 * clamp(metals, -2, .3)), 5, .85 * m);
}
export const kindLeft = (m: number): Gone['kind'] => m < NEUTRON ? 'white dwarf' : m < HOLE ? 'neutron star' : 'black hole';
export function remnant(m: number, gyr: number, metals: number, u: number): Pick<Body, 'make' | 'mass' | 'radius' | 'temperature' | 'day' | 'warmth' | 'gone'> {
  const since = Math.max(1e-6, gyr - life(m)), kind = kindLeft(m), mass = left(m, metals, u), gone: Gone = { kind, born: Number(m.toPrecision(4)), since: Number(since.toPrecision(4)) }, kg = mass * SUN_KG;
  if (kind === 'black hole') return { make: 'hole', mass: kg, radius: 2 * G * kg / det.whole(lightSpeedMS, 2), temperature: 0, warmth: 0, day: 1, gone };
  if (kind === 'neutron star') {
    const t = Number(crustHeat(since * 1e9).toPrecision(6)); return { make: 'star', mass: kg, radius: 12000, temperature: t, warmth: t, day: 1, gone };
  }
  const x = pow(mass / 1.454, 2 / 3), radius = .01125 * Math.sqrt(1 / x - x), light = pow(.0088 * pow(mass, 5 / 7) / since, 1.4), t = Math.min(1e5, temperatureKFromLR(light, radius));
  return { make: 'star', mass: kg, radius: radius * SUN_M, temperature: t, warmth: t, day: 86400 * (.5 + 2 * u), gone };
}
export function leavings(m: number, gyr: number, metals: number, u: number, seed: number): ReturnType<typeof remnant> & Pick<Body, 'compact'> {
  const b = remnant(m, gyr, metals, u), { kind, since } = b.gone!; if (kind === 'black hole') return b;
  const spin = kind === 'neutron star' ? spinOf(seed, since) : null, day = spin?.day ?? b.day;
  return { ...b, day, compact: compactOf({ kind, mass: b.mass / SUN_KG, radius: b.radius, temperature: b.temperature, since, day, ...spin ? { field: spin.field } : {} }, seed) };
}
const YEAR = 31557600;
/**
 * Mass of a giver over the eater's up to which the feeding lasts, by the giver's mass, suns. To .7: beyond it the giver swells faster than its lobe and the two merge (Politano 1996, as Wijnen and others 2015 give it, arXiv 1503.05197, eq. 1).
 * Heavier: beyond it the gas comes over in a rush, at the pace at which the star's heat can follow (Belloni and others 2018, arXiv 1806.05687, appendix A4); what comes of that rush is not told here, it counts as merged. Over 1.7 as at 1.7.
 */
export function steady(m: number): number {
  if (m <= .4342) return 2 / 3; if (m <= .7) return 2.244 * pow(m - .4342, 1.364) + 2 / 3;
  if (m <= .82) return ((23.9492 * m - 50.3456) * m + 34.3213) * m - 6.35018; if (m <= 1.17) return ((-17.2016 * m + 51.4274) * m - 49.7704) * m + 16.8633;
  const x = Math.min(m, 1.7); return ((((-2.01893 * x - 10.5146) * x + 109.538) * x - 278.879) * x + 289.253) * x - 106.499;
}
/**
 * A living star that would reach over its lobe at this distance: null where it does not; 'merged' where the feeding would run away; else the distance at which it just fills it, and the gas that comes over, kg/s.
 * Waves of gravity draw small stars together, and swollen ones grow over their lobe: King, Kolb and Szuszkiewicz 1997 (arXiv astro-ph/9705036), eq. 10 and 8, with their lobe's answer 2q - 5/3; a grown star feeds steadily while that is under 0.
 * Over three hours a small star's wind brakes the pair: 1e-9 suns a year at 3 hours and 1e-8 at 6, a line between, as Townsley and Gansicke 2009 (arXiv 0811.2447) draw it; beyond 6 hours it stays (OURS).
 */
export function feeding(giver: Pick<Body, 'mass' | 'radius'>, eater: Pick<Body, 'mass'>, near: number): null | 'merged' | { a: number; rate: number } {
  const q = giver.mass / eater.mass, share = lobe(q); if (giver.radius < share * near) return null;
  const m = giver.mass / SUN_KG, m1 = eater.mass / SUN_KG, swollen = giver.radius / SUN_M > 1.6 * pow(m, .8); if (q > (swollen ? .8 : steady(m))) return 'merged';
  const a = giver.radius / share, hours = kepler3(a, giver.mass + eater.mass) / 3600, answer = 2 * q - 5 / 3;
  const waves = 2.52e-8 / (1 - answer) * m1 * m * m / pow(m1 + m, 1 / 3) * pow(hours, -8 / 3), more = swollen ? 7.26e-10 / -answer * pow(m, 1.46) * pow(hours / 24, .93) : hours > 3 ? 1e-9 * pow(Math.min(hours, 6) / 3, 3.3219) : 0;
  return { a, rate: Number(((waves + more) * SUN_KG / YEAR).toPrecision(4)) };
}
/** Heat of a white dwarf that is fed, K (Townsley and Gansicke 2009, eq. 2). */
export const fedHeat = (rate: number, suns: number) => 17000 * pow(rate * YEAR / SUN_KG / 1e-10, .25) * suns / .9;
// source: Shibazaki et al. 1989; Bhattacharya & van den Heuvel 1991; Tauris et al. 2012 (from memory)
export function spunUp(b: Pick<Body, 'mass' | 'radius' | 'day' | 'gone' | 'compact'>, giver: number, rateKgS: number, share: number, seed: number): Pick<Body, 'mass' | 'day' | 'compact'> {
  const m = b.mass / SUN_KG, most = 1.5e-8 * m / 1.4, pace = rateKgS * YEAR / SUN_KG, lands = Math.min(pace, most), since = b.gone!.since, years = share * Math.min(since * 1e9, .5 * giver / SUN_KG / pace), more = lands * years, now = m + more;
  const old = b.compact!.field, field = Math.min(old, Number(Math.max(old / (1 + more / 1e-4), 1e8).toPrecision(4)));
  const least = 1.9 * pow(field / 1e9, 6 / 7) * pow(now / 1.4, -5 / 7) * pow(lands / most, -3 / 7), took = more > 0 ? pow(.22 * pow(now / 1.4, 1 / 3) / more, .75) : Infinity, day = Number(Math.min(b.day, Math.max(least, took, 1) / 1e3).toPrecision(9));
  return { mass: now * SUN_KG, day, compact: compactOf({ kind: 'neutron star', mass: now, radius: b.radius, since, day, field }, seed) };
}
