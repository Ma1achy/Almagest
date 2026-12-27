/**
 * The record of a star system: stars, planets, moons, rings, belts and comets as plain numbers. It is made once from a seed (make.ts),
 * may be edited (edit.ts), and says where everything is at any moment (orbit.ts). Metres, kilograms, seconds, radians, kelvins.
 * Axes are right-handed here, the system's plane square to z; place.ts turns them into the scene's, which are left-handed.
 */
import * as det from '../det';
import { byName, childOf } from '../../core/chain';
import type { Gone } from './stars/remnant';
import type { Compact } from './stars/compact';
import type { DiscState } from './stars/hole';
import type { Gassy } from './air/gassy';

export type V3 = [number, number, number];

/** An ellipse for ever. The period follows from its size and the masses. `phase`: share of the orbit done at the clock's zero. */
export interface Orbit { a: number; e: number; inc: number; node: number; peri: number; phase: number }
export type Kind = 'star' | 'planet' | 'moon' | 'dwarf' | 'comet';
/** What a body is made of outside; its light and colour follow from this (place.ts). */
export type Make = 'star' | 'rock' | 'cloud' | 'sea' | 'ice' | 'neptune' | 'giant' | 'soot' | 'hole';
export interface Ring { inner: number; outer: number; /** optical depth square to the ring */ depth: number; /** share of ice in its grains */ ice: number; seed: number; /** It is one of the systems that are known, with their own edges and depths (kinds/ring/systems.ts). */ like?: 'saturn' | 'uranus' | 'neptune' | 'rock' | 'young' | 'wide' }
export interface Body {
  mix?: import('./air/layers').PlanetMix;
  id: string; name: string; kind: Kind; make: Make;
  /** What it goes round: a body or a pair. The first star, and members of a pair, have none. */
  about: string | null; orbit: Orbit | null;
  mass: number; radius: number;
  /** Of a star's surface; 0 for others. */
  temperature: number;
  /** Turning: seconds a turn, tilt of the pole against the pole of the orbit, direction of that tilt, turn at the clock's zero. Locked: one face to what it goes round. */
  day: number; tilt: number; lean: number; turn: number; locked: boolean;
  /** Mean over the orbit, K; pressure of its air, Pa. */
  warmth: number; air: number;
  /** Heat of the tides in it, W m-2 of its ground, where that is worth telling. */ tide?: number;
  /** Half of a double planet: it goes round one of its own kind. */ twin?: true;
  /** What a star left whose life is over (remnant.ts). */ gone?: Gone;
  /** Its own seed on the chain (core/chain.ts): what is made on it hangs here. Absent for what a person put there. */ seed?: number;
  /** Seeds of the imagined life and the peoples it has at the universe's settings (universe/common.ts). Never kept: it follows. */ carries?: { imagined?: number; peoples?: number };
  /** Seed of its ground, where a kept record says it (kept.json). */ land?: number;
  ring?: Ring;
  /** Of a black hole: gas coming in, as a share of the Eddington limit, and which of the discs it makes (hole.ts, DISCS). */
  fed?: { eddington: number; disc?: DiscState };
  /** Of a neutron star or a white dwarf (compact.ts). */
  compact?: Compact;
  /** Of a white dwarf in a kept record: years since it threw off a shell, m s-1, and the shell's seed; else by the clock (kinds/star/corona/nova-shell.ts). */
  shell?: { years: number; speed: number; seed: number };
  /** Of a star whose look is its gas or dust (gassy.ts), and where its pattern stands in a kept record. */
  gas?: Gassy; pattern?: { seed: number; t: number };
  /** Of a star in a kept record, how it stood when the record was made: share of its cycle of spots gone; hours since a flare over its widest group; the study's ejection under way; and a telescope's disc over it, dark up to the first radius and clear from the second. */
  staged?: { cycle?: number; flare?: number; thrown?: true; mask?: [number, number]; /** drawn as a deep soft body of gas, whatever the switch (giant.ts, GIANT) */ deep?: true };
  /** Of a star that fills its lobe: which body its gas falls to, and how much of it, kg/s. */
  feeds?: { to: string; rate: number; /** through the disc, where a kept record says it; else outbursts come by the clock */ through?: number };
  /** Of a star with a disc in which planets form, or belts of debris: which (young.ts). */
  birth?: string;
}
/** Two bodies or pairs going round their common middle. The second as seen from the first follows `orbit`. */
export interface Pair { id: string; members: [string, string]; about: string | null; orbit: Orbit }
export interface Belt { id: string; name: string; about: string; inner: number; outer: number; thick: number; inc: number; node: number; mass: number; ice: number }
export interface Spec { elements?: import('../elements').Inventory; seed: number; /** of the main star, suns */ mass: number; /** Gyr */ age: number; /** log10 of metals over the Sun's */ metals: number; stars?: number;
  /** Causes that are not ours in its universe (universe/common.ts, LAWS); left out for ours. */ planets?: number; wet?: number; giants?: number; multiples?: number;
  /** The main star is dead: the mass it was born with, suns, a step of remnant.ts `BORN`. `mass` then says nothing. */ dead?: number;
  /** How crowded the place is: quarters of a decade over .001 stars a cubic parsec (makers/galaxy/scene/crowd.ts); as near the Sun when left out. */ crowd?: number;
  /** Light at 0.62 um over the Sun's, for a star seen in the galaxy before one goes there. */ light?: number;
  /** The main body is a black hole, fed at this share of the Eddington limit (hole.ts). */ fed?: number; /** And its disc; thin when left out. */ disc?: DiscState;
  /** One star with this disc (young.ts), and the moment its record holds for, as the clock writes it: later the disc has turned. */ birth?: string; since?: string; /** A kept neutron star, a pair that feeds or a star of gas (compact.ts, COMPACTS; feeding.ts, PAIRS; gassy.ts, GASSY), whose record holds for `since` too. */ compact?: string }
export interface StarSystem { discs?: Record<string, import('./orbits/birth-disc').BirthDisc>; spec: Spec; bodies: Body[]; pairs: Pair[]; belts: Belt[] }

export const G = 6.6743e-11, AU = 149597870700, SUN_KG = 1.98847e30, SUN_M = 6.957e8, SUN_K = 5772, EARTH_KG = 5.9722e24, EARTH_M = 6.371e6, DAY = 86400, STEFAN = 5.670374419e-8;

/** A body's own seed on the chain; by its name where the record has none. */
export const ownSeed = (s: StarSystem, b: Body): number => b.seed ?? byName(s.spec.seed, 'body', b.id);
/** Seed of a body as a world: land, species and all that stands on it go on from here. */
export const faceSeed = (s: StarSystem, b: Body): number => (s.spec.seed ^ Math.imul(b.id.charCodeAt(0), 0x9e3779b1)) >>> 0;
export const worldSeed = (s: StarSystem, b: Body): number => childOf(ownSeed(s, b), 'world');
export const bodyOf = (s: StarSystem, id: string) => s.bodies.find(b => b.id === id);
export const pairOf = (s: StarSystem, id: string) => s.pairs.find(p => p.id === id);
/** Mass of a body or of both halves of a pair. */
export function massOf(s: StarSystem, id: string): number {
  const b = bodyOf(s, id);
  if (b) return b.mass;
  const p = pairOf(s, id);
  return p ? massOf(s, p.members[0]) + massOf(s, p.members[1]) : 0;
}
/** Seconds of one round of a body, or of a pair's members round each other. */
export function periodOf(s: StarSystem, id: string): number {
  const b = bodyOf(s, id), p = pairOf(s, id);
  if (b?.orbit && b.about) return kepler3(b.orbit.a, massOf(s, b.about) + b.mass);
  return p ? kepler3(p.orbit.a, massOf(s, id)) : Infinity;
}
export const kepler3 = (a: number, mass: number) => 2 * Math.PI * Math.sqrt(a * a * a / (G * mass));
/** The shortest day of a heap held by its own pull alone, s: a round over its equator. Faster, it flies apart: some 2.2 h for rock, 4.7 for light ice. Bodies under 200 m can be one piece and turn faster. */
export const shortestDay = (mass: number, radius: number) => kepler3(radius, mass);
export const luminosity = (b: Body) => 4 * Math.PI * b.radius * b.radius * STEFAN * det.whole(b.temperature, 4);
export const stars = (s: StarSystem) => s.bodies.filter(b => b.kind === 'star');
export const gravity = (b: Pick<Body, 'mass' | 'radius'>) => G * b.mass / (b.radius * b.radius);
/** Stars under a body or pair. */
export const starsUnder = (s: StarSystem, id: string): Body[] => { const b = bodyOf(s, id); return b ? b.kind === 'star' ? [b] : [] : pairOf(s, id)?.members.flatMap(m => starsUnder(s, m)) ?? []; };
// source: OURS, rock and ice in belts and in bodies under 1e22 kg, a tenth of our moon, may be taken apart
const SMALL_BODY_KG = 1e22;
export const looseMassKg = (s: StarSystem, home?: Body): number => s.belts.reduce((sum, b) => sum + b.mass, 0) + s.bodies.reduce((sum, b) => sum + (b !== home && (b.kind === 'planet' || b.kind === 'moon' || b.kind === 'dwarf') && b.mass < SMALL_BODY_KG ? b.mass : 0), 0);
