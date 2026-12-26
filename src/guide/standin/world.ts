/**
 * STAND-IN. The state of a world as the numbers its land, life and people read, worked out from the system record of `contents/systems.ts`.
 * Fields and units are those of `World` in the creature generator (tools/objects/creature-generator/src/world.rs), plus a few the land needs,
 * so that the real planet record can take its place. Every draw has its own lane of the world's own name.
 */
import { child, uniform, type Name } from '../../photometric/census/chance';
import { exp, log, pow } from '../../universe/det';
import type { Sun, World } from '../shapes';

export interface State {
  name: Name; kind: World['kind'];
  /** Pull, m/s2. */ g: number; /** Radius, km. */ radius: number;
  /** Air: kg/m3, bar, and bar of oxygen. */ air: number; p: number; o2: number;
  /** Mean warmth and half the change from day to night, C. */ t: number; swing: number;
  /** Surface of the sun, K; light on the world, W/m2. */ star: number; flux: number;
  /** One face always to its sun. */ locked: boolean; /** Hours from noon to noon. */ day: number; /** Days of 24 h in its year. */ year: number;
  /** Lean of the axis, degrees. */ tilt: number;
  /** Metres of rain a year; share of land that is marsh; mean wind, m/s. */ rain: number; marsh: number; wind: number;
  /** Share of the surface under the sea. */ sea: number; /** Fires within: 0 dead to 1 always breaking out. */ fire: number;
  /** Gyr since most of the ground was last made new. */ age: number;
  life: boolean; people: boolean; rings: boolean; suns: number; moons: number;
}
const near = (n: Name, lane: number, spread: number) => { let s = 0; for (let i = 0; i < 6; i++) s += uniform(n, lane + i); return (s - 3) * 1.414 * spread; };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** States of worlds that are known (ours.ts): these are not made up. */
export const given = new WeakMap<World, State>();
export function stateOf(w: World, suns: readonly Sun[], ageGyr: number, moonOf?: { days: number; au: number }): State {
  const known = given.get(w); if (known) return known;
  const n = child(w.name, 7000), u = (l: number) => uniform(n, l), s = suns[0]!, light = suns.filter(q => q.far < 1).reduce((a, q) => a + q.light, 0) || s.light;
  const au = moonOf?.au ?? w.far, g = 9.81 * w.mass / (w.radius * w.radius), year = 365.25 * Math.sqrt(au * au * au / Math.max(0.05, s.mass));
  const locked = moonOf ? false : w.far < 0.46 * pow(s.mass, 1 / 3), solid = w.mass <= 4.5;
  // Air is kept by weight and lost to warmth; a tenth of worlds have far more.
  const hold = clamp(g * w.radius / (w.kelvin / 288) - 0.18, 0, 6), bar = !solid ? 1 : hold <= 0 ? 0 : hold * exp(near(n, 1, 0.7) - 0.4) * (u(8) < 0.08 ? 30 : 1);
  const p = bar < 0.002 ? 0 : bar, t = w.kelvin - 273.15, wet = w.water > 0.05 && t > -30 && p > 0.02 && t < 1 / (1 / 373.15 - 2.0427e-4 * log(p)) - 288, life = w.life;
  const day = locked ? year * 24 : moonOf ? moonOf.days * 24 : clamp(exp(log(22) + near(n, 10, 0.55)), 5, 900);
  return {
    name: w.name, kind: w.kind, g, radius: w.radius * 6371, p, air: p * 1e5 * 0.031 / (8.314 * w.kelvin), o2: life ? Math.min(p * 0.4, 0.1 + 0.22 * u(20)) : 0,
    t, swing: locked ? 0 : (p > 0 ? 9 / Math.sqrt(Math.max(0.05, p)) : 90) * (0.5 + u(21)) * Math.min(3, Math.sqrt(day / 24)), star: s.kelvin, flux: 1361 * light / (au * au), locked, day, year,
    tilt: locked ? 0 : Math.round(clamp(Math.abs(near(n, 22, 18)) + 2, 0, 88)), rain: wet ? w.water * exp(near(n, 28, 0.6)) * 1.1 : 0, marsh: wet ? 0.25 * u(34) * u(34) : 0, wind: p > 0 ? 5 * exp(near(n, 35, 0.45)) / Math.sqrt(Math.max(0.3, Math.sqrt(p))) : 0,
    sea: t > -20 && p > 0.02 && t < 1 / (1 / 373.15 - 2.0427e-4 * log(p)) - 288 ? clamp(w.water * 1.05 - 0.12 * u(41), 0, 0.96) : 0, fire: clamp(0.35 * Math.sqrt(w.mass) + 0.5 * u(42) * u(43) + (w.kind === 'lava world' ? 0.6 : 0) - 0.03 * ageGyr, 0, 1), age: ageGyr,
    life, people: w.people, rings: w.rings, suns: suns.length, moons: w.moons.length,
  };
}
/** Dry matter grown in a year, g/m2: the lesser of what warmth and rain allow (the law of the creature generator, `growth`). */
export const growth = (s: State) => Math.min(3000 / (1 + exp(1.315 - 0.119 * s.t)), 3000 * (1 - exp(-0.664 * s.rain))) * Math.min(1.2, s.flux / 1000 * (s.locked ? 1.5 : 1));
export const solid = (s: State) => !['gas dwarf', 'ice giant', 'gas giant', 'hot giant'].includes(s.kind);
