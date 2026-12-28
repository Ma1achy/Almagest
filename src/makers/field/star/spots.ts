import { DAY, SUN_K } from '../../../universe/systems/record';
import { Chance, clamp, smooth } from '../../../universe/systems/chance';
import { seconds, steps, window, type Moment } from '../../../universe/time/clock';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { spotSet, type Draw, type SpotLaw } from '../../../makers/field/star/sun-groups';
import type { StarLook } from '../../../makers/field/star/look';

// source: cloud/stars-look-3 spots.py
export const POLES = 1536;
export const SUN_G = 274;
const TAU = 2 * Math.PI;

// source: Antares/Betelgeuse supergiant cells; transition ESTIMATE
export const slack = (gravity: number) => 1 - smooth(-.1, .6, Math.log10(100 * gravity));
// source: Sun 1.34 Mm, cloud/stars-look-3 red dwarf; T/g ESTIMATE
export const granule = (kelvin: number, gravity: number, radiusM: number) => Math.max(.004 * (1 - smooth(3300, 4300, kelvin)), Math.min(.85, 1.34e6 * (kelvin / SUN_K) * (SUN_G / gravity) / radiusM * (1 + 14 * slack(gravity))));
// source: Sun 0.15, cloud/stars-look-3; 7500 K cutoff ESTIMATE
export const boil = (kelvin: number, gravity: number) => Math.min(.62, clamp(.15 * (kelvin / SUN_K) ** 3, .03, .25) * (1 + 1.8 * (1 - smooth(1.2, 3.5, Math.log10(100 * gravity)))) + .45 * slack(gravity)) * (1 - smooth(7000, 8000, kelvin));
// source: Sun 8 min granule lifetime; scaling ESTIMATE
export const boilS = (kelvin: number, gravity: number) => 480 * Math.sqrt(kelvin / SUN_K) * SUN_G / gravity;
export function spotted(kelvin: number, dayS: number): number {
  const overturn = kelvin > 6600 ? 0 : 12 + 58 * (1 - smooth(3200, 5800, kelvin));
  return overturn ? .3 * Math.min(1, (dayS / DAY / overturn / .13) ** -2) * (1 - smooth(6200, 6600, kelvin)) : 0;
}
export interface Spot { at: Vector3; radius: number }
export interface Pole { at: Vector3; strength: number }
// source: cloud/stars-look-3 (red dwarf, Sun); interpolation ESTIMATE
export const spotLaw = (cover: number): SpotLaw => ({ cover, size: .05 * Math.sqrt(cover / .09), belts: [10 - 4 * (1 - smooth(.002, .09, cover)), 28 + 27 * smooth(.002, .09, cover)], polar: .12 * smooth(.02, .09, cover), life: 60 });
export function spotsAt(look: StarLook, kelvin: number, t: Moment): { spots: Spot[]; poles: Pole[];   size: number } {
  const cover = spotted(kelvin, look.day) * Math.max(0, 1 - 1.2 * slack(look.gravity));
  if (cover < 3e-5) return { spots: [], poles: [], size: .01 };
  const law = spotLaw(cover), chance = (...a: number[]): Draw => { const c = new Chance((look.seed ^ Math.imul(a[0]!, 0x9e3779b1)) >>> 0, (Math.imul((a[1] ?? 0) + 1, 0x85ebca6b) ^ Math.imul((a[2] ?? 0) + 1, 0xc2b2ae35)) >>> 0); let k = 0; return { u: () => c.u(1, k++), n: () => c.n(2, k++) }; };
  const { spots, poles } = spotSet(law, seconds(t) / DAY, TAU * new Chance(look.seed >>> 0, 0x57a7).u(1), chance);
  poles.sort((a, b) => Math.abs(b.strength) - Math.abs(a.strength)); spots.sort((a, b) => b.radius - a.radius);
  return { spots, poles: poles.slice(0, POLES), size: law.size };
}
export function kept<T>(most: number) {
  const all = new Map<string, T>();
  return (key: string, make: () => T): T => {
    let v = all.get(key);
    if (v === undefined) { v = make(); if (all.size >= most) all.delete(all.keys().next().value!); all.set(key, v); }
    return v;
  };
}
const spotsKept = kept<ReturnType<typeof spotsAt>>(8);
export function spotsSeen(look: StarLook, kelvin: number, t: Moment): ReturnType<typeof spotsAt> {
  const cover = spotted(kelvin, look.day), step = steps(DAY * .6 * (12 + 60 * Math.min(1, cover * 10)) / 3000), n = window(t, step).number;
  return spotsKept(`${look.seed} ${look.gravity} ${look.day} ${kelvin} ${n}`, () => spotsAt(look, kelvin, n * step));
}
