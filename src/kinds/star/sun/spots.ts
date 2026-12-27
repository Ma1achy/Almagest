/** The laws of a star's granules and spots, by its record and the clock; the shares of light and the sources are told in star.ts. */
import { DAY, SUN_K } from '../../../universe/systems/record';
import { Chance, clamp, smooth } from '../../../universe/systems/chance';
import { seconds, steps, window, type Moment } from '../../../universe/time/clock';
import type { V3 } from '../../../core/light/sunlight';
import { spotSet, type Draw, type SpotLaw } from '../../../makers/field/star/sun-groups';
import type { StarLook } from '../index';

/** The study's red dwarf has 1415 (cloud/stars-look-3, spots.py). */
export const POLES = 1536;
export const SUN_G = 274;
const TAU = 2 * Math.PI;

/** 0 for all stars but supergiants, 1 for the slackest of them: from log g .6 to -.1 (cgs) their own churning holds the gas up and the cells grow huge, up to half the disc (seen on Antares and Betelgeuse [M]; the law between [A]). */
export const slack = (gravity: number) => 1 - smooth(-.1, .6, Math.log10(100 * gravity));
/** Size of a granule over the star's radius: 1.34 Mm on the Sun [M], growing with the height over which the gas thins, T / g [A: linear]. The coolest dwarfs have .004, as the study drew its red dwarf; the law alone gives .0013 there [A: chosen for the picture]. */
export const granule = (kelvin: number, gravity: number, radiusM: number) => Math.max(.004 * (1 - smooth(3300, 4300, kelvin)), Math.min(.85, 1.34e6 * (kelvin / SUN_K) * (SUN_G / gravity) / radiusM * (1 + 14 * slack(gravity))));
/** Spread of the light among granules: .15 on the Sun [M]; less on cool stars (.03 on the study's red dwarf), more on warm ones and in thin air (.13 on a red giant, .6 on a supergiant, as the study has them), none where no gas boils at the surface, above some 7500 K [A]. */
export const boil = (kelvin: number, gravity: number) => Math.min(.62, clamp(.15 * (kelvin / SUN_K) ** 3, .03, .25) * (1 + 1.8 * (1 - smooth(1.2, 3.5, Math.log10(100 * gravity)))) + .45 * slack(gravity)) * (1 - smooth(7000, 8000, kelvin));
/** Life of a granule, s: 8 minutes on the Sun [M], longer as they are wider over the speed of sound [A]. */
export const boilS = (kelvin: number, gravity: number) => 480 * Math.sqrt(kelvin / SUN_K) * SUN_G / gravity;
/** Share of the star under spots: from the turning over the time a cell of gas takes to turn over; .3 at most, .1 % for the Sun [A: shape of the law of activity]. */
export function spotted(kelvin: number, dayS: number): number {
  const overturn = kelvin > 6600 ? 0 : 12 + 58 * (1 - smooth(3200, 5800, kelvin));
  return overturn ? .3 * Math.min(1, (dayS / DAY / overturn / .13) ** -2) * (1 - smooth(6200, 6600, kelvin)) : 0;
}
export interface Spot { at: V3; radius: number }
/** A pole under the surface: where, and its strength over the peak field of 3000 G times its depth squared. */
export interface Pole { at: V3; strength: number }
/** What the study's rules are asked for, from the share a star has under spots. Its red dwarf has .09: radius .05, belts 10 to 55 degrees, .12 of it in one spot near the pole. Radii go with the root of the share, so the number of spots stays; belts and polar spot shrink towards the Sun's [A: the way between]. */
export const spotLaw = (cover: number): SpotLaw => ({ cover, size: .05 * Math.sqrt(cover / .09), belts: [10 - 4 * (1 - smooth(.002, .09, cover)), 28 + 27 * smooth(.002, .09, cover)], polar: .12 * smooth(.02, .09, cover), life: 60 });
/** Spots and the poles under them, on the star's own axes, by the study's rules (sun-groups.ts, spotSet). */
export function spotsAt(look: StarLook, kelvin: number, t: Moment): { spots: Spot[]; poles: Pole[]; /** typical radius of a leader */ size: number } {
  const cover = spotted(kelvin, look.day) * Math.max(0, 1 - 1.2 * slack(look.gravity));
  if (cover < 3e-5) return { spots: [], poles: [], size: .01 };
  const law = spotLaw(cover), chance = (...a: number[]): Draw => { const c = new Chance((look.seed ^ Math.imul(a[0]!, 0x9e3779b1)) >>> 0, (Math.imul((a[1] ?? 0) + 1, 0x85ebca6b) ^ Math.imul((a[2] ?? 0) + 1, 0xc2b2ae35)) >>> 0); let k = 0; return { u: () => c.u(1, k++), n: () => c.n(2, k++) }; };
  const { spots, poles } = spotSet(law, seconds(t) / DAY, TAU * new Chance(look.seed >>> 0, 0x57a7).u(1), chance);
  // The strongest first: should there be too many, the smallest pores go.
  poles.sort((a, b) => Math.abs(b.strength) - Math.abs(a.strength)); spots.sort((a, b) => b.radius - a.radius);
  return { spots, poles: poles.slice(0, POLES), size: law.size };
}
/** The last few of what does not change from picture to picture, by all that it follows from: a star's own objects are new in each picture. */
export function kept<T>(most: number) {
  const all = new Map<string, T>();
  return (key: string, make: () => T): T => {
    let v = all.get(key);
    if (v === undefined) { v = make(); if (all.size >= most) all.delete(all.keys().next().value!); all.set(key, v); }
    return v;
  };
}
const spotsKept = kept<ReturnType<typeof spotsAt>>(8);
/** Spots move and grow in steps of a three thousandth of a group's shortest life, some minutes: a hundredth of their size at most. The steps are those of the clock, so a moment looks the same however it was reached. */
export function spotsSeen(look: StarLook, kelvin: number, t: Moment): ReturnType<typeof spotsAt> {
  const cover = spotted(kelvin, look.day), step = steps(DAY * .6 * (12 + 60 * Math.min(1, cover * 10)) / 3000), n = window(t, step).number;
  return spotsKept(`${look.seed} ${look.gravity} ${look.day} ${kelvin} ${n}`, () => spotsAt(look, kelvin, n * step));
}
