import { luminosityW } from '../../core/physics/light/stellar';
import { astronomicalUnitM, solarMassKg, solarRadiusM, solarTemperatureK, stefanWm2K4 } from '../../core/physics/constants';
/**
 * The record of a star system: stars, planets, moons, rings, belts and comets as plain numbers. It is made once from a seed (make.ts),
 * may be edited (edit.ts), and says where everything is at any moment (orbit.ts). Metres, kilograms, seconds, radians, kelvins.
 */
import { kepler3, gravityM3KgS2 as G } from '../../core/physics/orbits/period';
import { TAU, type Vector3 as Triple } from '../../core/math/vec';
import { JULIAN_CENTURY_S } from '../time/julian';
import type { Gone } from './stars/remnant';
import type { Compact } from './stars/compact';
import type { DiscState } from './stars/hole';
import type { Gassy } from './air/gassy';

export type Vector3 = Triple;

export interface Orbit {
  a: number; e: number; inc: number; node: number; peri: number; phase: number;
  frame?: 'system';
  series?: import('../../core/physics/orbits/spherical-series').SphericalSeries;
  secular?: { fromCentury: number; toCentury: number; aMPerCentury: number; ePerCentury: number; incRadPerCentury: number; nodeRadPerCentury: number; periRadPerCentury: number; periodS: number };
}
export type Kind = 'star' | 'planet' | 'moon' | 'dwarf' | 'comet';
export type GiantLookName = 'jupiter' | 'saturn' | 'neptune' | 'uranus' | 'hot' | 'veiled' | 'puffy' | 'helium' | 'spinner' | 'dwarf' | 'losing';
export type Make = 'star' | 'rock' | 'cloud' | 'sea' | 'ice' | 'neptune' | 'giant' | 'soot' | 'hole';
export interface Ring { inner: number; outer: number;   depth: number;   ice: number; seed: number;   like?: 'saturn' | 'uranus' | 'neptune' | 'rock' | 'young' | 'wide' }
export interface Host { gm: number; radiusM: number; j2: number; starM: number; starKg: number; tilt: number }
export interface TiltedRing {
  a0: number;
  a1: number;
  depth: number;
  rough: number;
  seed: number;
  gaps?: readonly (readonly [from: number, to: number])[];
  colour: readonly [number, number, number];
  dust: number;
  way: 1 | -1;
  plane: 'equator' | 'laplace' | 'free';
  incl?: number;
  node?: number;
  ecc?: number;
  peri?: number;
  thick?: number;
  clump?: number;
  shade?: number;
}
export interface Tilted { host: Host; rings: readonly TiltedRing[] }
export interface Body {
  mix?: import('./air/layers').PlanetMix;
  id: string; name: string; kind: Kind; make: Make;
  about: string | null; orbit: Orbit | null;
  mass: number; radius: number;
  temperature: number;
  /** Turning: seconds a turn, tilt of the pole against the pole of the orbit, direction of that tilt, turn at the clock's zero. Locked: one face to what it goes round. */
  day: number; tilt: number; lean: number; turn: number; locked: boolean; turnWithOrbit?: false;
  /** Mean over the orbit, K; pressure of its air, Pa. */
  warmth: number; air: number; surfaceWarmthK?: number; seaShare?: number;
  like?: GiantLookName; bondAlbedo?: number; intrinsicFluxWm2?: number;
  /** Heat of the tides in it, W m-2 of its ground, where that is worth telling. */ tide?: number;
    twin?: true;
    gone?: Gone;
    seed?: number;
    carries?: { imagined?: number; peoples?: number };
    land?: number;
  ring?: Ring;
  fed?: { eddington: number; disc?: DiscState };
  compact?: Compact;
  /** Of a white dwarf in a kept record: years since it threw off a shell, m s-1, and the shell's seed; else by the clock (kinds/cosmos/star/corona/nova-shell.gpu.ts). */
  shell?: { years: number; speed: number; seed: number };
  gas?: Gassy; pattern?: { seed: number; t: number };
  /** Of a star in a kept record, how it stood when the record was made: share of its cycle of spots gone; hours since a flare over its widest group; the study's ejection under way; and a telescope's disc over it, dark up to the first radius and clear from the second. */
  staged?: { cycle?: number; flare?: number; thrown?: true; mask?: [number, number];   deep?: true };
  /** Of a star that fills its lobe: which body its gas falls to, and how much of it, kg/s. */
  feeds?: { to: string; rate: number;   through?: number };
  birth?: string;
}
export interface Pair { id: string; members: [string, string]; about: string | null; orbit: Orbit }
export interface Belt { id: string; name: string; about: string; inner: number; outer: number; thick: number; inc: number; node: number; mass: number; ice: number }
export interface Spec { elements?: import('../elements').Inventory; seed: number;   mass: number; /** Gyr */ age: number;   metals: number; stars?: number;
    planets?: number; wet?: number; giants?: number; multiples?: number;
    dead?: number;
  /** How crowded the place is: quarters of a decade over .001 stars a cubic parsec (makers/cosmos/galaxy/scene/crowd.ts); as near the Sun when left out. */ crowd?: number;
  /** Light at 0.62 um over the Sun's, for a star seen in the galaxy before one goes there. */ light?: number;
  fed?: number;   disc?: DiscState;
    birth?: string; since?: string;   compact?: string;   laid?: import('./laid').LaidName }
export interface StarSystem {
  orientation?: readonly [Readonly<Vector3>, Readonly<Vector3>, Readonly<Vector3>];
  discs?: Record<string, import('./orbits/birth-disc').BirthDisc>; spec: Spec; bodies: Body[]; pairs: Pair[]; belts: Belt[] }

export const AU = astronomicalUnitM, SUN_KG = solarMassKg, SUN_M = solarRadiusM, SUN_K = solarTemperatureK, EARTH_KG = 5.9722e24, EARTH_M = 6.371e6, DAY = 86400, STEFAN = stefanWm2K4;

export { faceSeed, ownSeed, worldSeed } from './seed';
export const specKey = (spec: Spec): string => JSON.stringify(spec);
export const bodyOf = (s: StarSystem, id: string) => s.bodies.find(b => b.id === id);
export const pairOf = (s: StarSystem, id: string) => s.pairs.find(p => p.id === id);
export function massOf(s: StarSystem, id: string): number {
  const b = bodyOf(s, id);
  if (b) return b.mass;
  const p = pairOf(s, id);
  return p ? massOf(s, p.members[0]) + massOf(s, p.members[1]) : 0;
}
export const roundS = (o: Orbit, massKg: number) => o.secular?.periodS ?? kepler3(o.a, massKg);
export const ellipseTurns = ({ secular }: Orbit, sinceS: number) => secular ? (secular.nodeRadPerCentury + secular.periRadPerCentury) / TAU * (sinceS / JULIAN_CENTURY_S) : 0;
export const siderealS = (o: Orbit, massKg: number) => o.secular ? 1 / (1 / o.secular.periodS + ellipseTurns(o, 1)) : kepler3(o.a, massKg);
/** Seconds of one round of a body, or of a pair's members round each other. */
export function periodOf(s: StarSystem, id: string): number {
  const b = bodyOf(s, id), p = pairOf(s, id);
  if (b?.orbit && b.about) return roundS(b.orbit, massOf(s, b.about) + b.mass);
  return p ? kepler3(p.orbit.a, massOf(s, id)) : Infinity;
}
/** The shortest day of a heap held by its own pull alone, s: a round over its equator. Faster, it flies apart: some 2.2 h for rock, 4.7 for light ice. Bodies under 200 m can be one piece and turn faster. */
export const shortestDay = (mass: number, radius: number) => kepler3(radius, mass);
export const luminosity = (b: Body) => luminosityW(b.radius, b.temperature);
export const stars = (s: StarSystem) => s.bodies.filter(b => b.kind === 'star');
export const gravity = (b: Pick<Body, 'mass' | 'radius'>) => G * b.mass / (b.radius * b.radius);
// source: Lineweaver & Norman 2010, ice pulls itself round from about 200 km of radius, rock from 250 to 300 km
const ROCK_LIMIT_M = 2.5e5;
const ICE_LIMIT_M = 2e5;
export const isSmallBody = (b: Body): boolean =>
  (b.kind === 'dwarf' || b.kind === 'comet' || b.kind === 'moon')
  && (b.make === 'rock' ? b.radius <= ROCK_LIMIT_M : (b.make === 'ice' || b.make === 'soot') && b.radius <= ICE_LIMIT_M)
  && !(b.air > 50);
export const starsUnder = (s: StarSystem, id: string): Body[] => { const b = bodyOf(s, id); return b ? b.kind === 'star' ? [b] : [] : pairOf(s, id)?.members.flatMap(m => starsUnder(s, m)) ?? []; };
// source: OURS, rock and ice in belts and in bodies under 1e22 kg, a tenth of our moon, may be taken apart
const SMALL_BODY_KG = 1e22;
export const looseMassKg = (s: StarSystem, home?: Body): number => s.belts.reduce((sum, b) => sum + b.mass, 0) + s.bodies.reduce((sum, b) => sum + (b !== home && (b.kind === 'planet' || b.kind === 'moon' || b.kind === 'dwarf') && b.mass < SMALL_BODY_KG ? b.mass : 0), 0);
