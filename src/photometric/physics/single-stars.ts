/**
 * Single stars out of a population: each gets its own mass, temperature and light from what its record holds already (red light, age, seed), by the law the maker of
 * systems uses, so that a star is the same thing as a point and as a disc. What the stars shown singly send out is taken from the population, band by band: a galaxy
 * keeps its light and its colour. Not joined yet: it waits for the star records of the spine (docs/ports/port-stars-holes.md).
 */
import * as det from '../../universe/det';
import { Chance, clamp, smooth } from '../../universe/systems/chance';
import { dwarf, redLight, starOf } from '../../universe/systems/bodies';
import { leaves } from '../body/star';

/** Where a star's light is given: um. */
export const RED_UM = .62;
export interface Single { mass: number; radius: number; temperature: number; ageGyr: number }

/**
 * A star of this red light (Suns, at .62 um) in a population of this age. Its own age lies about the population's, a tenth of a dex apart [A], its temperature 3 % about the law's [A].
 *   On the main sequence, if one that bright still lives; near its top one in eight has left it and is a red giant of the same red light [A: the share of a life spent so].
 *   Brighter than that: a giant that cools as it brightens. Of stars born with more than 8 suns, three in four are blue ones of 9000 to 25000 K instead [A, from memory: blue
 *   supergiants outnumber red ones by some three to one in our galaxy].
 */
export function single(light: number, logAge: number, seed: number): Single {
  const c = new Chance(seed >>> 0, 0x57a2), ageGyr = 10 ** (Math.min(logAge + .1 * clamp(c.n(0), -2.5, 2.5), 10.14) - 9), own = starOf(light, ageGyr), spread = det.exp(.03 * clamp(c.n(2), -2.5, 2.5));
  const most = clamp(det.pow(10 / Math.max(ageGyr, 1e-3), .4), .5, 100), top = dwarf(most), glow = redLight(top.radius, top.temperature), of = (mass: number, t: number): Single => ({ mass, temperature: t, radius: Math.sqrt(light / redLight(1, t)), ageGyr });
  if (light <= glow && c.u(1) > .125 * smooth(.02, .3, light / glow)) return of(own.mass, own.temperature * spread);
  if (most > 8 && light > glow && c.u(3) < .75) return of(most, 9000 * det.pow(25000 / 9000, c.u(4)));
  return of(most, (clamp(5350 - 480 * det.log(Math.max(light, 1)) / Math.LN10, 3500, 5200) + 900 * smooth(8, 30, most)) * spread);
}
/** Its light at a wavelength over that at .62 um: that of its disc (body/star.ts), so a point has the disc's hue. */
export const hueOf = (kelvin: number, um: number) => leaves(kelvin, um) / leaves(kelvin, RED_UM);

/** Stars of one kind among those shown: red light of each (Suns) and how many there are. */
export interface Shown { light: number; count: number }
export interface Balance {
  /** Light left to the smooth part, by band. Never below 0. */
  rest: number[];
  /** Share of a star's own hue that it may show, 0 to 1: under 1 only where the stars alone would send more in a band than the whole population has. */
  own: number;
}
/** Seeds in even steps give draws that lean on each other: a number well mixed. */
const mixed = (n: number) => { let h = Math.imul(n + 1, 0x9e3779b1); h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
/**
 * What is left of a population when these stars are shown singly. `whole`: its light by band, in Suns at that band's own wavelength as `hueOf` counts it; the sum over stars is
 * the one to be expected, not that of the stars a seed happens to give. `whole` = rest + stars, exactly, in each band; a galaxy's own stars then differ from it by their noise alone.
 */
export function balance(whole: readonly number[], um: readonly number[], logAge: number, shown: readonly Shown[], draws = 128): Balance {
  const red = shown.reduce((a, s) => a + s.light * s.count, 0), r = um.reduce((a, x, i) => Math.abs(x - RED_UM) < Math.abs(um[a]! - RED_UM) ? i : a, 0), stars = um.map(() => 0);
  for (const [k, s] of shown.entries()) for (let i = 0; i < draws; i++) { const T = single(s.light, logAge, mixed(k * draws + i)).temperature; um.forEach((x, b) => { stars[b]! += s.light * s.count / draws * hueOf(T, x); }); }
  // Where a band runs short every star's hue is drawn toward the population's: light by band = own x star's + (1 - own) x population's.
  const even = whole.map(w => w / whole[r]! * red); let own = 1;
  whole.forEach((w, b) => { if (stars[b]! > w && stars[b]! > even[b]!) own = Math.min(own, Math.max(0, (w - even[b]!) / (stars[b]! - even[b]!))); });
  return { own, rest: whole.map((w, b) => Math.max(0, w - own * stars[b]! - (1 - own) * even[b]!)) };
}
/** A shown star's light by band, after `balance`. */
export const starBands = (light: number, kelvin: number, um: readonly number[], whole: readonly number[], own: number) => {
  const r = um.reduce((a, x, i) => Math.abs(x - RED_UM) < Math.abs(um[a]! - RED_UM) ? i : a, 0);
  return um.map((x, b) => light * (own * hueOf(kelvin, x) + (1 - own) * whole[b]! / whole[r]!));
};
