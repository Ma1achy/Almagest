// Bodies of living rock: a third kind of plan beside plant.ts and beast.ts. A squat boulder that is a closed puzzle: a hub with a roof, and limbs that swing out of it.
// Numbers only; the solid is made from them by the job that draws. The same record, with its joints grown shut, is a dead one; with no limbs it is a plain weathered block.
// Growth is a spiral: a limb is added every so many years, so an old one has more limbs and each is larger than the next. No plan has a front, eyes or a face.
import { Rand, clamp, mix } from '../living-ground/kit.ts';
import type { Home } from './genome.ts';
export interface LithPlan { /** Half width, height, m. */ R: number; H: number; /** Turn of each limb, rad, its half width over R, and its size against the largest. */ limbs: { a: number; w: number; s: number }[]; /** Height of the shoulders, of the hollow under the hub, over H; how far in the limbs' inner faces lie, over R. */ shoulder: number; hollow: number; inner: number;
  /** Out-of-roundness of the block; number of flat faces; how worn its edges are, 0..1. */ odd: number; faces: number; worn: number; /** Growth: years between two layers that show, thickness of one, m. */ layer: number; /** Healed breaks. */ scars: number; /** Which stone it eats: 0 basalt, 1 iron-rich, 2 glass, 3 pale and silica-rich, 4 olivine-green. */ stone: number; /** Seams: 1 open and moving .. 0 grown shut. */ open: number }
export interface Lith { id: string; line: string; seed: number; /** Earth years. */ age: number; plan: LithPlan; mass: number; notes: string[] }
/** Laws. */
export const STONE = {
  /** Stone laid down each year, m, over the whole skin: fast when young, .15 mm at the end (OURS; corals 1 to 10 mm, tortoise plates about 1 mm, PRIOR). */ grows: (age: number): number => 0.00015 + 0.0016 * Math.exp(-age / 90),
  /** Half width at an age, m: the sum of all layers on a seed of 6 cm. */ size: (age: number): number => 0.06 + 0.00015 * age + 0.0016 * 90 * (1 - Math.exp(-age / 90)) * 2.6,
  /** A limb is added when the largest gap between limbs has grown wide enough: 4 at birth, up to 9. */ limbs: (age: number): number => Math.min(9, 4 + Math.floor(Math.log2(1 + age / 45))),
  /** Pull on the silicone in a shoulder for a weight, Pa: weight on `n` limbs at an arm, over the muscle's section and its lever. Silicone rubber tears near 7e6. */ strain: (mass: number, g: number, arm: number, n: number, r: number): number => mass * g * arm / n / (Math.PI * r * r * r * 0.7),
  /** Time to lift itself, s: the pumps of the veins give about 2 W a kilogram of muscle (OURS, a hundredth of an animal's). */ heave: (mass: number, g: number, up: number): number => mass * g * up / (2 * 0.12 * mass),
};
export function lith(h: Home, line: number, n: number, age?: number): Lith {
  const L = new Rand((h.seed * 7919 + line * 104729 + 99) >>> 0), s = (h.seed * 31 + line * 977 + n * 6151) >>> 0, r = new Rand(s); for (let i = 0; i < 5; i++) { L.u(); r.u(); }
  // the line sets the bearing, the single one its age and luck
  const flat = 0.52 + 0.16 * L.u(), wide = 0.28 + 0.08 * L.u(), stone = Math.floor(5 * L.u() ** 1.3), shoulder = 0.60 + 0.08 * L.u(), years = age ?? 60 * Math.exp(3.0 * r.u()), R = STONE.size(years) * (0.92 + 0.16 * r.u()), k = STONE.limbs(years);
  const limbs = Array.from({ length: k }, (_, i) => ({ s: mix(1, 0.66, i / Math.max(1, k - 1)) * (0.94 + 0.12 * r.u()), a: 0, w: 0 })), sum = limbs.reduce((t, l) => t + l.s + 0.12, 0); let a = 2 * Math.PI * r.u(); for (const l of limbs) { const part = 2 * Math.PI * (l.s + 0.12) / sum; l.a = a + part / 2 + 0.12 * part * (r.u() - 0.5); l.w = clamp(Math.sin(part / 2) * wide * 2.05, 0.10, 0.34); a += part; }
  const plan: LithPlan = { R, H: 2 * R * flat * (0.94 + 0.12 * r.u()), limbs, shoulder, hollow: 0.34 + 0.04 * L.u(), inner: 0.60 + 0.05 * L.u(), odd: 0.10 + 0.22 * r.u(), faces: 11 + Math.floor(9 * r.u()), worn: clamp(0.25 + years / 1500 + 0.2 * r.u(), 0, 1), layer: Math.max(0.004, STONE.grows(years) * 24), scars: Math.floor(1 + years / 260 + 2.5 * r.u()), stone, open: 1 };
  const mass = 2900 * 0.62 * Math.PI * R * R * plan.H, notes: string[] = [], rm = 0.16 * plan.H, pull = STONE.strain(mass, 9.81 * h.g, 0.5 * R, k, rm); if (pull > 2.3e6) notes.push(`shoulders strained ${(pull / 7e6).toFixed(2)} of tearing`); return { id: `r${h.seed}.${line}.${n}`, line: `r${h.seed}.${line}`, seed: s, age: years, plan, mass, notes };
}
/** The same body long dead: joints grown shut, edges worn. A plain block is one that never had limbs. */
export const dead = (b: Lith, years: number): Lith => ({ ...b, plan: { ...b.plan, open: 0, worn: clamp(b.plan.worn + years / 4000, 0, 1) } });
/** One line of numbers for the maker of solids. */
export const line = (b: Lith): string => { const p = b.plan; return [b.seed, p.R, p.H, p.shoulder, p.hollow, p.inner, p.odd, p.faces, p.worn, p.layer, p.scars, p.stone, p.open, b.age, p.limbs.length, ...p.limbs.flatMap(l => [l.a, l.w, l.s])].map(x => +x.toFixed(5)).join(' '); };
