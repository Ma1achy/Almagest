import { equilibriumRangeM } from '../../../../core/physics/orbits/tides';
import { eastNorthAt } from '../compass';
import { moment, seconds, steps, type Moment } from '../../../../universe/time/clock';
import { places } from '../../../../universe/systems/orbits/orbit';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import { bodyOf, periodOf, type Body, type StarSystem, type Vector3 } from '../../../../universe/systems/record';
import { balancedTideM, lowsOf, mostTideM, pullsOn } from '../../../shared/happenings/sky';

export interface TideContributor {
  readonly id: string;
  readonly name: string;
  readonly kind: Body['kind'];
  readonly rangeM: number;
}

export interface TideReading {
  readonly heightM: number;
  readonly equilibriumRangeM: number;
  readonly rateMS: number;
  readonly horizontalEastMS2: number;
  readonly horizontalNorthMS2: number;
  readonly rising: boolean;
  readonly lockedStill: boolean;
  readonly contributors: readonly TideContributor[];
}

export interface TideSchedule {
  readonly currentM: number;
  readonly rangeM: number;
  readonly rising: boolean;
  readonly hoursToNextHigh: number | null;
  readonly hoursToNextLow: number | null;
}

export const NO_TIDE: TideReading = { heightM: 0, equilibriumRangeM: 0, rateMS: 0, horizontalEastMS2: 0, horizontalNorthMS2: 0, rising: false, lockedStill: false, contributors: [] };
const PROBE_S = 30;
const PROBE_STEPS = steps(PROBE_S);
const PROBE_RAD = 1e-3;
const unit3 = (a: Vector3): Vector3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

interface Pull { readonly system: StarSystem; readonly world: Body; readonly address: string }

function pullOf(system: StarSystem | undefined, bodyId: string | undefined): Pull | undefined {
  const world = system && bodyId ? bodyOf(system, bodyId) : undefined;
  return system && world && world.mass > 0 && world.radius > 0 ? { system, world, address: world.id } : undefined;
}

// source: the full swing of the second-degree figure between the point under the mass and a quarter round, 3/2 (m / M) R^4 / d^3; a locked world keeps only what its oval orbit and its tilt move.
function contributorsAt({ system, world }: Pull, at: Moment): TideContributor[] {
  const all = places(system, at), here = all.get(world.id)!;
  return system.bodies.filter(b => pullsOn(world, b) && b.mass > 0).map(b => {
    const there = all.get(b.id)!, away = Math.hypot(there[0] - here[0], there[1] - here[1], there[2] - here[2]);
    const whole = equilibriumRangeM(b.mass, world.mass, world.radius, away);
    const moved = world.locked && world.orbit && world.about === b.id ? Math.min(1, 3 * world.orbit.e + Math.abs(Math.sin(world.tilt))) : 1;
    return { id: b.id, name: b.name, kind: b.kind, rangeM: whole * moved };
  });
}

// source: the pull along the ground that moves water is the gravity, G M / R^2, times the slope of the sea in balance, towards where it would stand higher.
function alongGround(of: Pull, dir: Vector3, at: Moment): [eastMS2: number, northMS2: number] {
  const [east, north] = eastNorthAt(dir);
  const gravityMS2 = G * of.world.mass / of.world.radius ** 2;
  const slope = (way: Vector3) => (balancedTideM(of, unit3([dir[0] + PROBE_RAD * way[0], dir[1] + PROBE_RAD * way[1], dir[2] + PROBE_RAD * way[2]]), at)
    - balancedTideM(of, unit3([dir[0] - PROBE_RAD * way[0], dir[1] - PROBE_RAD * way[1], dir[2] - PROBE_RAD * way[2]]), at)) / (2 * PROBE_RAD * of.world.radius);
  return [gravityMS2 * slope(east), gravityMS2 * slope(north)];
}

export function highestTideM(system: StarSystem | undefined, bodyId: string | undefined, at: Moment): number {
  const of = pullOf(system, bodyId);
  return of ? mostTideM(of, at) : 0;
}

export function tideAt(system: StarSystem | undefined, bodyId: string | undefined, dir: Vector3, at: Moment): TideReading {
  const of = pullOf(system, bodyId);
  if (!of) return NO_TIDE;
  const contributors = contributorsAt(of, at);
  const rangeM = contributors.reduce((sum, c) => sum + c.rangeM, 0);
  const lockedStill = of.world.locked && rangeM < 1e-6;
  const heightM = balancedTideM(of, dir, at);
  if (lockedStill) return { ...NO_TIDE, heightM, lockedStill, contributors };
  const rateMS = (balancedTideM(of, dir, moment(at + PROBE_STEPS)) - balancedTideM(of, dir, moment(at - PROBE_STEPS))) / (2 * PROBE_S);
  const [horizontalEastMS2, horizontalNorthMS2] = alongGround(of, dir, at);
  return { heightM, equilibriumRangeM: rangeM, rateMS, horizontalEastMS2, horizontalNorthMS2, rising: rateMS > 0, lockedStill, contributors };
}

export function tideScheduleAt(system: StarSystem | undefined, bodyId: string | undefined, dir: Vector3, at: Moment): TideSchedule {
  const now = tideAt(system, bodyId, dir, at);
  const of = pullOf(system, bodyId);
  const out = { currentM: now.heightM, rangeM: now.equilibriumRangeM, rising: now.rising };
  if (!of || now.lockedStill || now.equilibriumRangeM < 1e-5) return { ...out, hoursToNextHigh: null, hoursToNextLow: null };
  const dayS = of.world.locked ? periodOf(of.system, of.world.id) : Math.abs(of.world.day);
  const every = steps(dayS / 32), span = steps(Math.min(1.6 * dayS, 30 * 86400));
  const next = (sign: 1 | -1): number | null => {
    for (const found of lowsOf(t => sign * balancedTideM(of, dir, t), every, at, moment(at + span))) {
      if (found.at > at) return seconds(moment(found.at - at)) / 3600;
    }
    return null;
  };
  return { ...out, hoursToNextHigh: next(-1), hoursToNextLow: next(1) };
}
