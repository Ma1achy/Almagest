/**
 * What is left of a star whose life is over, by the mass it had, how long ago it ended and its metals; and how often a star that still shines has such a companion. No draws of its own: chances come in.
 * Which masses leave what: 8 and 20 suns, round numbers (PRIOR; the second is not sharp in nature). Masses of white dwarfs: Cummings and others 2018. Cooling: Mestel's law, too warm by some 10 %
 * beyond 5 billion years, where the core freezes. Of pairs, 86 % are torn apart when a star explodes (Renzo and others 2019).
 */
import * as det from '../det';
import { clamp } from './chance';
import { life } from './bodies';
import { compactOf, crustHeat, spinOf } from './compact';
import { lobe } from './roche';
import { G, SUN_K, SUN_KG, SUN_M, type Body } from './record';

const pow = det.pow, NEUTRON = 8, HOLE = 20, MOST = 150;
export interface Gone { kind: 'white dwarf' | 'neutron star' | 'black hole'; /** Mass it was born with, suns. */ born: number; /** Gyr since its end. */ since: number }
/** Masses a dead star alone may have had, suns: 256 even steps of the logarithm, so that a link needs eight bits. */
export const BORN: readonly number[] = Array.from({ length: 256 }, (_, i) => Number((.5 * det.exp(i / 255 * 5.703782474656201)).toPrecision(4)));
/** The heaviest star alive after so many Gyr: `life` the other way round. */
export const oldest = (gyr: number) => clamp(pow(10 / Math.max(gyr, 1e-3), .4), .5, 100);
/** Stars born by mass, any unit: Kroupa 2001. */
const born = (m: number) => m < .5 ? pow(m, -1.3) : .5 * pow(m, -2.3);
/** Share of stars that have company (make.ts starCount). */
export const company = (m: number) => clamp(.46 * pow(m, .45), .2, .9);
/** Share of pairs that outlast the end of one: some white dwarfs merged with their companion on the way (Toonen and others 2017: 25 % of them have one, of sunlike stars 50 %); of holes less is known (PRIOR). */
const lasts = (m: number) => m < NEUTRON ? .6 : m < HOLE ? .14 : .5;
/** Even steps in the logarithm from the oldest living mass to the heaviest: masses, and how many of `count` lie under each. */
function ladder(from: number, count: (m: number) => number): { m: number[]; sum: number[] } {
  const n = 48, step = det.log(MOST / from) / n, m = [from], sum = [0];
  for (let i = 0; i < n; i++) { const x = from * det.exp((i + .5) * step); m.push(from * det.exp((i + 1) * step)); sum.push(sum[i]! + count(x) * x * step); }
  return { m, sum };
}
const pick = ({ m, sum }: ReturnType<typeof ladder>, u: number) => { const t = u * sum.at(-1)!; let i = 1; while (i < sum.length - 1 && sum[i]! < t) i++; return m[i - 1]! + (m[i]! - m[i - 1]!) * clamp((t - sum[i - 1]!) / Math.max(sum[i]! - sum[i - 1]!, 1e-300), 0, 1); };
/** Of stars of this mass that have company: the share whose companion was the heavier one and is dead. Companions' masses lie evenly under the heavier one's. `birth`: that one's mass by an even chance. */
export function widowed(mass: number, gyr: number): { share: number; birth(u: number): number } {
  const l = ladder(Math.max(oldest(gyr), mass), m => born(m) * company(m) * lasts(m) / (.88 * m)), dead = l.sum.at(-1)!;
  return { share: dead / (dead + born(mass) * company(mass)), birth: u => pick(l, u) };
}
/**
 * OPEN FAULT: in a volume of the star field 3 % of the white dwarfs have company, where surveys find about 25 %. These laws give 20 % for stars of all masses as they are born; the field fills a volume with stars of
 * nearly one mass and mostly young, which hardly ever have a dead companion. It ends when the field has a true spread of masses and ages.
 */
/** The lightest star that the star field draws, suns: fainter ones are in its glow. */
export const FAINTEST = .35;
/** Lone dead stars for each living one the star field draws, in a population this old. */
export function lone(gyr: number): { each: number; birth(u: number): number } {
  const top = oldest(gyr), l = ladder(top, m => born(m) * (1 - .5 * company(m) * lasts(m))), low = Math.min(FAINTEST, .7 * top); let alive = 0;
  for (let i = 0, n = 48, step = det.log(top / low) / n; i < n; i++) { const m = low * det.exp((i + .5) * step); alive += born(m) * m * step; }
  return { each: l.sum.at(-1)! / alive, birth: u => pick(l, u) };
}
/** Mass that is left, suns. `u`: an even chance, for the spread of neutron stars. */
export function left(m: number, metals: number, u = .5): number {
  if (m < NEUTRON) return Math.min(1.35, m < 2.85 ? .08 * m + .489 : m < 3.6 ? .187 * m + .184 : .107 * m + .471);
  if (m < HOLE) return 1.2 + .4 * u;
  // Fewer metals, less wind, more left: from about a third of the mass to most of it (PRIOR).
  return clamp(.35 * m * pow(10, -.3 * clamp(metals, -2, .3)), 5, .85 * m);
}
export const kindLeft = (m: number): Gone['kind'] => m < NEUTRON ? 'white dwarf' : m < HOLE ? 'neutron star' : 'black hole';
/** The body itself. `gyr`: age of the system. */
export function remnant(m: number, gyr: number, metals: number, u: number): Pick<Body, 'make' | 'mass' | 'radius' | 'temperature' | 'day' | 'warmth' | 'gone'> {
  const since = Math.max(1e-6, gyr - life(m)), kind = kindLeft(m), mass = left(m, metals, u), gone: Gone = { kind, born: Number(m.toPrecision(4)), since: Number(since.toPrecision(4)) }, kg = mass * SUN_KG;
  if (kind === 'black hole') return { make: 'hole', mass: kg, radius: 2 * G * kg / 299792458 ** 2, temperature: 0, warmth: 0, day: 1, gone };
  if (kind === 'neutron star') {
    const t = Number(crustHeat(since * 1e9).toPrecision(6)); return { make: 'star', mass: kg, radius: 12000, temperature: t, warmth: t, day: 1, gone };
  }
  const x = pow(mass / 1.454, 2 / 3), radius = .01125 * Math.sqrt(1 / x - x), light = pow(.0088 * pow(mass, 5 / 7) / since, 1.4), t = Math.min(1e5, SUN_K * pow(light / (radius * radius), .25));
  return { make: 'star', mass: kg, radius: radius * SUN_M, temperature: t, warmth: t, day: 86400 * (.5 + 2 * u), gone };
}
/** The same with what hangs on its own seed: turning of a neutron star, field, heated caps. */
export function leavings(m: number, gyr: number, metals: number, u: number, seed: number): ReturnType<typeof remnant> & Pick<Body, 'compact'> {
  const b = remnant(m, gyr, metals, u), { kind, since } = b.gone!; if (kind === 'black hole') return b;
  const spin = kind === 'neutron star' ? spinOf(seed, since) : null, day = spin?.day ?? b.day;
  return { ...b, day, compact: compactOf({ kind, mass: b.mass / SUN_KG, radius: b.radius, temperature: b.temperature, since, day, ...spin ? { field: spin.field } : {} }, seed) };
}
const YEAR = 31557600, LIGHT = 299792458;
/** Heavier than this against the eater, a giver that loses gas shrinks slower than its lobe: the two merge (PRIOR, one number for all stars; nature's lies between .6 and over 1). */
const STEADY = .83;
/**
 * A living star that would reach over its lobe at this distance: null where it does not; 'merged' where the feeding would run away; else the distance at which it just fills it, and the gas that comes over, kg/s.
 * Small stars drift together by the waves of gravity and, over three hours, by their winds (Patterson 1984); swollen ones grow (King and others 1996). Both fits from memory.
 */
export function feeding(giver: Pick<Body, 'mass' | 'radius'>, eater: Pick<Body, 'mass'>, near: number): null | 'merged' | { a: number; rate: number } {
  const q = giver.mass / eater.mass, share = lobe(q); if (giver.radius < share * near) return null;
  if (q > STEADY) return 'merged';
  const a = giver.radius / share, all = giver.mass + eater.mass, m = giver.mass / SUN_KG, hours = 2 * Math.PI * Math.sqrt(a * a * a / (G * all)) / 3600;
  const waves = giver.mass * 6.4 * G ** 3 * giver.mass * eater.mass * all / (LIGHT ** 5 * a ** 4) / (1.23 - q);
  const swollen = giver.radius / SUN_M > 1.6 * pow(m, .8), more = swollen ? 4e-10 * pow(hours / 24, .93) * pow(m, 1.47) : hours > 3 ? 6e-12 * pow(hours, 3.3) : 0;
  return { a, rate: Number((waves + more * SUN_KG / YEAR).toPrecision(4)) };
}
/** Heat of a white dwarf that is fed, K (Townsley and Gansicke 2009, from memory). */
export const fedHeat = (rate: number, suns: number) => 17000 * pow(rate * YEAR / SUN_KG / 1e-10, .25) * suns / .9;
