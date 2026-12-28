import { solarLuminosityW } from '../../../core/physics/constants';
import { byName, childOf, draw, bellDraw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { AU, luminosity, shortestDay, starsUnder, worldSeed, type Belt, type Body, type Orbit, type StarSystem, type Vector3 } from '../../../universe/systems/record';
import { kepler3 } from '../../../core/physics/orbits/period';
import { balance } from '../../../universe/systems/bodies';
import { formOf, type Form, type SmallBody } from './form';
import { roundHost, type Moving } from './moving';
import { reflectsOf, STUFF, stuffOf, type Stuff } from './stuff';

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
  for (let k = 1; k <= whole; k++) sum += k ** -power;
  // source: Euler and Maclaurin, the tail of a sum of powers
  return count <= whole ? sum : sum + ((count + 0.5) ** (1 - power) - (whole + 0.5) ** (1 - power)) / (1 - power);
};

interface Ranks { readonly largestM: number; readonly count: number; readonly q: number }
const radiusAtRank = ({ largestM, q }: Ranks, index: number): number => largestM * (index + 1) ** (-1 / q);
const countOver = (largestM: number, leastM: number, q: number): number => Math.max(1, Math.floor((largestM / leastM) ** q));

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

interface BeltLaw extends Ranks { readonly seed: number; readonly icy: boolean; readonly massKg: number; readonly suns: number }
const beltLaws = new WeakMap<Belt, BeltLaw>();

function beltLaw(s: StarSystem, belt: Belt): BeltLaw {
  const had = beltLaws.get(belt);
  if (had) return had;
  const icy = belt.ice > 0.3, density = icy ? MEAN_KG_M3.ice : MEAN_KG_M3.rock;
  const named = s.bodies.filter(b => b.kind === 'dwarf' && b.about === belt.about && b.orbit!.a >= belt.inner && b.orbit!.a <= belt.outer);
  const massKg = Math.max(belt.mass * 0.1, belt.mass - named.reduce((sum, b) => sum + b.mass, 0));
  let largestM = (3 * massKg / (4 * Math.PI * density)) ** (1 / 3), count = countOver(largestM, BELT_LEAST_M, BELT_Q);
  for (let round = 0; round < 8; round++) {
    largestM = (3 * massKg / (4 * Math.PI * density * powerSum(count, 3 / BELT_Q))) ** (1 / 3);
    count = countOver(largestM, BELT_LEAST_M, BELT_Q);
  }
  const suns = starsUnder(s, belt.about).reduce((sum, st) => sum + luminosity(st), 0) / SUN_W;
  const law = { seed: byName(s.spec.seed, 'place', `belt:${belt.id}`), icy, massKg, largestM, count, q: BELT_Q, suns };
  beltLaws.set(belt, law);
  return law;
}

function memberAt(s: StarSystem, belt: Belt, index: number): BeltMember {
  const law = beltLaw(s, belt), { icy } = law, seed = childOf(law.seed, 'body', index), radiusM = radiusAtRank(law, index);
  const a = belt.inner + (belt.outer - belt.inner) * draw(seed, 'belt.a');
  const orbit: Orbit = {
    a,
    e: Math.min(0.28, Math.abs(0.06 * bellDraw(seed, 'belt.e'))),
    inc: Math.abs(belt.inc + belt.thick * 0.5 * bellDraw(seed, 'belt.inc')),
    node: (belt.node + TAU * draw(seed, 'belt.node')) % TAU,
    peri: TAU * draw(seed, 'belt.peri'),
    phase: draw(seed, 'belt.phase'),
  };
  const warmthK = balance(Math.max(law.suns, 1e-6), a / AU, icy ? 0.35 : 0.1, orbit.e);
  const born = { seed, radiusM, massKg: 0, dayS: 0, ageGyr: Math.min(4.1, Math.max(0.05, s.spec.age)), from: icy ? 'cold' as const : 'belt' as const, icy };
  const stuff = stuffOf(born, warmthK), massKg = 4 / 3 * Math.PI * radiusM ** 3 * STUFF[stuff].densityKgM3;
  const drawnDayS = 86400 * 10 ** (-0.4 + 0.35 * bellDraw(seed, 'belt.day'));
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
  const { icy, massKg, largestM, count } = beltLaw(s, belt), totalAreaM2 = Math.PI * largestM ** 2 * powerSum(count, 2 / BELT_Q);
  return {
    beltId: belt.id, count, largestM, leastM: BELT_LEAST_M, totalMassKg: massKg, totalAreaM2, icy,
    opticalDepth: totalAreaM2 / (Math.PI * (belt.outer ** 2 - belt.inner ** 2)),
  };
}

const LOOKED_AT = 4096;
const largest = new WeakMap<Belt, BeltMember[]>();

export interface Near<T> { readonly members: readonly (T & Moving & { readonly distanceM: number; readonly angularRad: number })[]; readonly count: number; readonly lookedAt: number }

function nearest<T extends { small: SmallBody; orbit: Orbit; index: number }>(all: readonly T[], count: number, moving: (member: T) => Moving, eyeM: Vector3, most: number): Near<T> {
  const members = all.map(member => {
    const now = moving(member), distanceM = Math.hypot(now.posM[0] - eyeM[0], now.posM[1] - eyeM[1], now.posM[2] - eyeM[2]);
    return { ...member, ...now, distanceM, angularRad: member.small.radiusM / Math.max(distanceM, member.small.radiusM) };
  });
  members.sort((a, b) => b.angularRad - a.angularRad || a.distanceM - b.distanceM || a.index - b.index);
  return { members: members.slice(0, most), count, lookedAt: all.length };
}

export function beltNear(s: StarSystem, belt: Belt, eyeM: Vector3, time: Moment, most = 64): Near<BeltMember> {
  const { count } = beltLaw(s, belt);
  let all = largest.get(belt);
  if (!all) largest.set(belt, all = Array.from({ length: Math.min(count, LOOKED_AT) }, (_, i) => memberAt(s, belt, i)));
  const move = roundHost(s, belt.about, time);
  return nearest(all, count, m => move(m.orbit, m.small.massKg), eyeM, most);
}

// source: Tiscareno and others 2006, Nature 440, 648: some 1e7 moonlets of 20 m and more in Saturn's rings; 2008, AJ 135, 1083: N(>R) as R^-5
const RING_Q = 5, RING_LEAST_M = 20, SATURN_COUNT = 1e7;
// source: Saturn's A ring, 122170 to 136775 km, optical depth 0.5 (Colwell and others 2009)
const SATURN_AREA_DEPTH_M2 = Math.PI * (136775e3 ** 2 - 122170e3 ** 2) * 0.5;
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
  const count = Math.floor(SATURN_COUNT * Math.PI * (ring.outer ** 2 - ring.inner ** 2) * ring.depth / SATURN_AREA_DEPTH_M2);
  return succeeded({ ring, count, largestM: RING_LEAST_M * Math.max(count, 1) ** (1 / RING_Q), q: RING_Q });
}

function pieceAt(s: StarSystem, host: Body, law: Ranks & { ring: NonNullable<Body['ring']> }, index: number): RingPiece {
  const { ring } = law, seed = childOf(byName(s.spec.seed, 'place', `ring:${host.id}`), 'body', index), radiusM = radiusAtRank(law, index), icy = ring.ice >= 0.4;
  const a = ring.inner + (ring.outer - ring.inner) * draw(seed, 'ring.a');
  const orbit: Orbit = {
    a, e: 2e-4 * draw(seed, 'ring.e'), inc: 2e-4 * draw(seed, 'ring.inc'),
    node: TAU * draw(seed, 'ring.node'), peri: TAU * draw(seed, 'ring.peri'), phase: draw(seed, 'ring.phase'),
  };
  const born = { seed, radiusM, massKg: 0, dayS: kepler3(a, host.mass), ageGyr: Math.min(4.1, Math.max(0.05, s.spec.age)), from: 'ring' as const, icy };
  const stuff = stuffOf(born, host.warmth), density = Math.min(STUFF[stuff].densityKgM3, 3 * host.mass / (LOBE * a ** 3));
  return {
    address: `${host.id}/ring/${index}`, index, hostId: host.id, seed, orbit, stuff, reflects: reflectsOf(stuff),
    small: { ...born, massKg: 4 / 3 * Math.PI * radiusM ** 3 * density, strengthPa: STUFF[stuff].strengthPa },
  };
}

export function ringPiece(s: StarSystem, host: Body, index: number): Result<RingPiece, NoRing | NoSuchMember> {
  const law = ringLaw(host);
  if (!law.ok) return law;
  const there = inRange(host.id, index, law.value.count);
  return there.ok ? succeeded(pieceAt(s, host, law.value, index)) : there;
}

export interface RingPiecesSummary { readonly count: number; readonly largestM: number; readonly totalAreaM2: number }
export function ringPiecesSummary(host: Body): Result<RingPiecesSummary, NoRing> {
  const law = ringLaw(host);
  if (!law.ok) return law;
  const { count, largestM } = law.value;
  return succeeded({ count, largestM, totalAreaM2: count ? Math.PI * largestM ** 2 * powerSum(count, 2 / RING_Q) : 0 });
}

export function ringNear(s: StarSystem, host: Body, eyeM: Vector3, time: Moment, most = 48): Result<Near<RingPiece>, NoRing> {
  const law = ringLaw(host);
  if (!law.ok) return law;
  const all = Array.from({ length: Math.min(law.value.count, LOOKED_AT) }, (_, i) => pieceAt(s, host, law.value, i));
  const move = roundHost(s, host.id, time);
  return succeeded(nearest(all, law.value.count, p => move(p.orbit, p.small.massKg), eyeM, most));
}
