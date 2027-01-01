import { cbrt, pow, pow10 } from '../../../core/math/det';
import { solarLuminosityW } from '../../../core/physics/constants';
import { byName, childOf, draw, bellDraw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { AU, luminosity, shortestDay, starsUnder, worldSeed, type Belt, type Body, type Orbit, type StarSystem, type Vector3 } from '../../../universe/systems/record';
import { kepler3 } from '../../../core/physics/orbits/period';
import { balance } from '../../../universe/systems/bodies';
import { formOf, type Form, type SmallBody } from './form';
import { memberOrbit, type OrbitalCells } from './search/cells';
import { BoundedMap } from '../../../core/memory/cache';
import { Rails } from './search/rails';
import { populationNear, type Near, type Search } from './search/near';
import { reflectsOf, STUFF, stuffOf, type Stuff } from './substance';

// source: Lineweaver & Norman 2010, ice pulls itself round from about 200 km of radius, rock from 250 to 300 km
const ROCK_LIMIT_M = 2.5e5;
const ICE_LIMIT_M = 2e5;
const SUN_W = solarLuminosityW;
const TAU = 2 * Math.PI;

export const isSmallBody = (b: Body): boolean =>
  (b.kind === 'dwarf' || b.kind === 'comet' || b.kind === 'moon')
  && (b.make === 'rock' ? b.radius <= ROCK_LIMIT_M : (b.make === 'ice' || b.make === 'soot') && b.radius <= ICE_LIMIT_M)
  && !(b.air > 50);

export interface SmallBodyDescriptor {
  readonly small: SmallBody;
  readonly stuff: Stuff;
  readonly form: Form;
  readonly reflects: readonly (readonly [um: number, share: number])[];
}

const descriptorCache = new WeakMap<Body, SmallBodyDescriptor>();

export function smallBodyOf(s: StarSystem, b: Body): SmallBodyDescriptor {
  let cached = descriptorCache.get(b);
  if (cached) return cached;
  const seed = worldSeed(s, b);
  const icy = b.make === 'ice' || b.kind === 'comet';
  const from = b.kind === 'comet' ? 'comet' as const
    : b.kind === 'moon' ? 'moon' as const
      : b.make === 'ice' ? 'cold' as const
        : 'belt' as const;
  const ageGyr = Number(Math.min(4.1, Math.max(0.05, s.spec.age)).toFixed(3));
  const preliminary: SmallBody = { seed, massKg: b.mass, radiusM: b.radius, dayS: Math.abs(b.day), ageGyr, from, icy };
  const stuff = stuffOf(preliminary, b.warmth, b.make === 'soot');
  const small: SmallBody = { ...preliminary, strengthPa: STUFF[stuff].strengthPa };
  cached = { small, stuff, form: formOf(small), reflects: reflectsOf(stuff) };
  descriptorCache.set(b, cached);
  return cached;
}

export const keepSmallBody = (b: Body, descriptor: SmallBodyDescriptor): void => { descriptorCache.set(b, descriptor); };

export type NoSuchMember = { readonly kind: 'no-such-member'; readonly of: string; readonly index: number; readonly count: number };
export type NoRing = { readonly kind: 'no-ring'; readonly body: string };

// source: Dohnanyi 1969, bodies ground down by collisions, N(>R) as R^-2.5
const BELT_Q = 2.5;
// source: smallest that is told apart, below which a belt is dust and gravel (choice of level, not of nature)
const BELT_LEAST_M = 150;
// source: mean densities that universe/systems/make.ts gives belts' own small worlds, less for the pores of small ones
const MEAN_KG_M3 = { rock: 2300, ice: 1100 };

const powerSum = (count: number, power: number): number => {
  const whole = Math.min(count, 64);
  let sum = 0;
  for (let k = 1; k <= whole; k++) sum += pow(k, -power);
  // source: Euler and Maclaurin, the tail of a sum of powers
  return count <= whole ? sum : sum + (pow(count + 0.5, 1 - power) - pow(whole + 0.5, 1 - power)) / (1 - power);
};

interface Ranks { readonly largestM: number; readonly count: number; readonly q: number }
const radiusAtRank = ({ largestM, q }: Ranks, index: number): number => largestM * pow(index + 1, -1 / q);
const countOver = (largestM: number, leastM: number, q: number): number => Math.max(1, Math.floor(pow(largestM / leastM, q)));

export interface BeltSummary {
  readonly beltId: string;
  readonly count: number;
  readonly largestM: number;
  readonly leastM: number;
  readonly totalMassKg: number;
  readonly totalAreaM2: number;
  readonly opticalDepth: number;
  readonly icy: boolean;
}

export interface BeltMember {
  readonly address: string;
  readonly index: number;
  readonly beltId: string;
  readonly seed: number;
  readonly orbit: Orbit;
  readonly small: SmallBody;
  readonly stuff: Stuff;
  readonly warmthK: number;
  readonly reflects: readonly (readonly [um: number, share: number])[];
}

interface BeltLaw extends Ranks { readonly seed: number; readonly icy: boolean; readonly massKg: number; readonly suns: number; readonly cells: OrbitalCells }
const beltLaws = new WeakMap<StarSystem, WeakMap<Belt, BeltLaw>>();

function beltLaw(s: StarSystem, belt: Belt): BeltLaw {
  let laws = beltLaws.get(s);
  if (!laws) beltLaws.set(s, laws = new WeakMap());
  const had = laws.get(belt);
  if (had) return had;
  const icy = belt.ice > 0.3, density = icy ? MEAN_KG_M3.ice : MEAN_KG_M3.rock;
  const named = s.bodies.filter(b => b.kind === 'dwarf' && b.about === belt.about && b.orbit!.a >= belt.inner && b.orbit!.a <= belt.outer);
  const massKg = Math.max(belt.mass * 0.1, belt.mass - named.reduce((sum, b) => sum + b.mass, 0));
  let largestM = cbrt(3 * massKg / (4 * Math.PI * density)), count = countOver(largestM, BELT_LEAST_M, BELT_Q);
  for (let round = 0; round < 8; round++) {
    largestM = cbrt(3 * massKg / (4 * Math.PI * density * powerSum(count, 3 / BELT_Q)));
    count = countOver(largestM, BELT_LEAST_M, BELT_Q);
  }
  const suns = starsUnder(s, belt.about).reduce((sum, st) => sum + luminosity(st), 0) / SUN_W;
  const seed = byName(s.spec.seed, 'place', `belt:${belt.id}`);
  const law = { seed, icy, massKg, largestM, count, q: BELT_Q, suns, cells: beltCells(belt, seed, count) };
  laws.set(belt, law);
  return law;
}

function beltCells(belt: Belt, seed: number, count: number): OrbitalCells {
  return {
    count,
    railAt: (index, radialCell, radialCells) => {
      const rail = childOf(seed, 'body', index);
      return {
        a: belt.inner + (belt.outer - belt.inner) * (radialCell + draw(rail, 'belt.a')) / radialCells,
        e: Math.min(0.28, Math.abs(0.06 * bellDraw(rail, 'belt.e'))),
        inc: Math.abs(belt.inc + belt.thick * 0.5 * bellDraw(rail, 'belt.inc')),
        node: (belt.node + TAU * draw(rail, 'belt.node')) % TAU,
        peri: TAU * draw(rail, 'belt.peri'),
        phase: radialCells === 1 ? 0 : draw(rail, 'belt.phase'),
      };
    },
    withinSector: index => draw(childOf(seed, 'body', index), 'belt.phase'),
  };
}

function memberAt(s: StarSystem, belt: Belt, index: number): BeltMember {
  const law = beltLaw(s, belt), { icy } = law, seed = childOf(law.seed, 'body', index), radiusM = radiusAtRank(law, index);
  const orbit = memberOrbit(law.cells, index);
  const warmthK = balance(Math.max(law.suns, 1e-6), orbit.a / AU, icy ? 0.35 : 0.1, orbit.e);
  const born = { seed, radiusM, massKg: 0, dayS: 0, ageGyr: Math.min(4.1, Math.max(0.05, s.spec.age)), from: icy ? 'cold' as const : 'belt' as const, icy };
  const stuff = stuffOf(born, warmthK), massKg = 4 / 3 * Math.PI * radiusM * radiusM * radiusM * STUFF[stuff].densityKgM3;
  const drawnDayS = 86400 * pow10(-0.4 + 0.35 * bellDraw(seed, 'belt.day'));
  const dayS = radiusM < 100 ? Math.max(60, drawnDayS) : Math.max(shortestDay(massKg, radiusM) * 1.02, drawnDayS);
  return {
    address: `${belt.id}/${index}`, index, beltId: belt.id, seed, orbit, stuff, warmthK, reflects: reflectsOf(stuff),
    small: { ...born, massKg, dayS, strengthPa: STUFF[stuff].strengthPa },
  };
}

function inRange(of: string, index: number, count: number): Result<number, NoSuchMember> {
  return Number.isInteger(index) && index >= 0 && index < count ? succeeded(index) : failed({ kind: 'no-such-member', of, index, count });
}

export function beltMember(s: StarSystem, belt: Belt, index: number): Result<BeltMember, NoSuchMember> {
  const there = inRange(belt.id, index, beltLaw(s, belt).count);
  return there.ok ? succeeded(memberAt(s, belt, index)) : there;
}

export function beltSummary(s: StarSystem, belt: Belt): BeltSummary {
  const { icy, massKg, largestM, count } = beltLaw(s, belt), totalAreaM2 = Math.PI * largestM * largestM * powerSum(count, 2 / BELT_Q);
  return {
    beltId: belt.id, count, largestM, leastM: BELT_LEAST_M, totalMassKg: massKg, totalAreaM2, icy,
    opticalDepth: totalAreaM2 / (Math.PI * (belt.outer * belt.outer - belt.inner * belt.inner)),
  };
}

const asSearch = (most: number | Search): Search => typeof most === 'number' ? { most } : most;
// source: OURS, a belt of some billions of pieces has 200,000 rails of 72 bytes
const RAIL_TABLES = 6;
const railTables = new BoundedMap<string, Rails>(RAIL_TABLES);
const railsOf = (s: StarSystem, about: string, cells: OrbitalCells, laid: readonly number[]): Rails =>
  railTables.getOrMake([about, cells.count, ...laid].join(), () => new Rails(s, about, cells));

export function beltNear(s: StarSystem, belt: Belt, eyeM: Vector3, time: Moment, most: number | Search = 64): Near<BeltMember> {
  const law = beltLaw(s, belt);
  return populationNear(s, belt.about, law.cells, railsOf(s, belt.about, law.cells, [law.seed, belt.inner, belt.outer, belt.inc, belt.node, belt.thick]), eyeM, time, asSearch(most), index => radiusAtRank(law, index), index => memberAt(s, belt, index));
}

// source: Tiscareno and others 2006, Nature 440, 648: some 1e7 moonlets of 20 m and more in Saturn's rings; 2008, AJ 135, 1083: N(>R) as R^-5
const RING_Q = 5, RING_LEAST_M = 20, SATURN_COUNT = 1e7;
// source: Saturn's A ring, 122170 to 136775 km, optical depth 0.5 (Colwell and others 2009)
const SATURN_AREA_DEPTH_M2 = Math.PI * (136775e3 * 136775e3 - 122170e3 * 122170e3) * 0.5;
// source: Porco and others 2007, Science 318, 1602: a moon in a ring grows until it fills its lobe, density 3 M / (1.59 a^3)
const LOBE = 1.59;

export interface RingPiece {
  readonly address: string;
  readonly index: number;
  readonly hostId: string;
  readonly seed: number;
  readonly orbit: Orbit;
  readonly small: SmallBody;
  readonly stuff: Stuff;
  readonly reflects: readonly (readonly [um: number, share: number])[];
}

function ringLaw(host: Body): Result<Ranks & { ring: NonNullable<Body['ring']> }, NoRing> {
  const { ring } = host;
  if (!ring) return failed({ kind: 'no-ring', body: host.id });
  const count = Math.floor(SATURN_COUNT * Math.PI * (ring.outer * ring.outer - ring.inner * ring.inner) * ring.depth / SATURN_AREA_DEPTH_M2);
  return succeeded({ ring, count, largestM: RING_LEAST_M * pow(Math.max(count, 1), 1 / RING_Q), q: RING_Q });
}

function ringCells(ring: NonNullable<Body['ring']>, seed: number, count: number): OrbitalCells {
  return {
    count,
    railAt: (index, radialCell, radialCells) => {
      const rail = childOf(seed, 'body', index);
      return {
        a: ring.inner + (ring.outer - ring.inner) * (radialCell + draw(rail, 'ring.a')) / radialCells,
        e: 2e-4 * draw(rail, 'ring.e'), inc: 2e-4 * draw(rail, 'ring.inc'),
        node: TAU * draw(rail, 'ring.node'), peri: TAU * draw(rail, 'ring.peri'),
        phase: radialCells === 1 ? 0 : draw(rail, 'ring.phase'),
      };
    },
    withinSector: index => draw(childOf(seed, 'body', index), 'ring.phase'),
  };
}

function pieceAt(s: StarSystem, host: Body, law: Ranks & { ring: NonNullable<Body['ring']> }, ringSeed: number, cells: OrbitalCells, index: number): RingPiece {
  const { ring } = law, seed = childOf(ringSeed, 'body', index), radiusM = radiusAtRank(law, index), icy = ring.ice >= 0.4;
  const orbit = memberOrbit(cells, index), { a } = orbit;
  const born = { seed, radiusM, massKg: 0, dayS: kepler3(a, host.mass), ageGyr: Math.min(4.1, Math.max(0.05, s.spec.age)), from: 'ring' as const, icy };
  const stuff = stuffOf(born, host.warmth), density = Math.min(STUFF[stuff].densityKgM3, 3 * host.mass / (LOBE * a * a * a));
  return {
    address: `${host.id}/ring/${index}`, index, hostId: host.id, seed, orbit, stuff, reflects: reflectsOf(stuff),
    small: { ...born, massKg: 4 / 3 * Math.PI * radiusM * radiusM * radiusM * density, strengthPa: STUFF[stuff].strengthPa },
  };
}

export function ringPiece(s: StarSystem, host: Body, index: number): Result<RingPiece, NoRing | NoSuchMember> {
  const law = ringLaw(host);
  if (!law.ok) return law;
  const there = inRange(host.id, index, law.value.count);
  if (!there.ok) return there;
  const seed = byName(s.spec.seed, 'place', `ring:${host.id}`);
  return succeeded(pieceAt(s, host, law.value, seed, ringCells(law.value.ring, seed, law.value.count), index));
}

export interface RingPiecesSummary { readonly count: number; readonly largestM: number; readonly totalAreaM2: number }
export function ringPiecesSummary(host: Body): Result<RingPiecesSummary, NoRing> {
  const law = ringLaw(host);
  if (!law.ok) return law;
  const { count, largestM } = law.value;
  return succeeded({ count, largestM, totalAreaM2: count ? Math.PI * largestM * largestM * powerSum(count, 2 / RING_Q) : 0 });
}

export function ringNear(s: StarSystem, host: Body, eyeM: Vector3, time: Moment, most: number | Search = 48): Result<Near<RingPiece>, NoRing> {
  const law = ringLaw(host);
  if (!law.ok) return law;
  const found = law.value, seed = byName(s.spec.seed, 'place', `ring:${host.id}`);
  const cells = ringCells(found.ring, seed, found.count);
  return succeeded(populationNear(s, host.id, cells, railsOf(s, host.id, cells, [seed, found.ring.inner, found.ring.outer, host.tilt, host.lean, host.orbit?.inc ?? 0, host.orbit?.node ?? 0, host.orbit?.peri ?? 0]), eyeM, time, asSearch(most), index => radiusAtRank(found, index), index => pieceAt(s, host, found, seed, cells, index)));
}
