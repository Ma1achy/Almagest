import { angle, type Vector3 } from '../../../../core/math/vec';
import { broken, failed, succeeded, type Result } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import { steps, type Moment } from '../../../../universe/time/clock';
import type { WaterPlaceQuery, WatersFace, WatersFault, WatersWorld } from '../face';
import type { LakeRelease } from './storage';
import { riverSpeedMS } from './inland';

export interface RiverRouting {
  readonly annual?: { readonly landRainM3S: number; readonly toSeaM3S: number; readonly inlandM3S: number };
  readonly cellM: number;
  readonly downstream: Int32Array;
  readonly directions: Float32Array;
  readonly reachStarts: Uint32Array;
  readonly runoffM3S: Float64Array;
  readonly meanDischargeM3S: Float64Array;
  readonly throughShare: Float64Array;
  readonly submerged?: Uint8Array;
}

export interface RunoffReading {
  readonly runoffM3S: number;
  readonly upstreamCells: number;
  readonly longestTravelS: number;
}

export interface RiverRunoffReading extends RunoffReading {
  readonly seasonalDischargeM3S: number;
}

// source: src/makers/land/planet-sites/living/basins.ts, wet cells are 1 and a spilling outlet is 2.
const SPILLING_OUTLET = 2;

export type LakeReleaseAt = (outlet: number, moment: Moment) => Answer<Pick<LakeRelease, 'releaseM3S'>>;

export type RainForRunoff = (direction: Vector3, moment: Moment) => Answer<{ readonly rainToNormal: number }>;

interface Upstream {
  readonly first: Int32Array;
  readonly next: Int32Array;
}

const upstreamOf = new WeakMap<RiverRouting, Upstream>();

function upstream(routing: RiverRouting): Upstream {
  const prior = upstreamOf.get(routing);
  if (prior) return prior;
  const first = new Int32Array(routing.downstream.length).fill(-1);
  const next = new Int32Array(first.length).fill(-1);
  for (let cell = first.length - 1; cell >= 0; cell--) {
    const to = routing.downstream[cell]!;
    if (to < 0) continue;
    next[cell] = first[to]!;
    first[to] = cell;
  }
  const links = { first, next };
  upstreamOf.set(routing, links);
  return links;
}

const directionOf = (routing: RiverRouting, cell: number): Vector3 =>
  [routing.directions[cell * 3]!, routing.directions[cell * 3 + 1]!, routing.directions[cell * 3 + 2]!];

function travelTimeS(routing: RiverRouting, radiusM: number, from: number, to: number): number {
  return (radiusM * angle(directionOf(routing, from), directionOf(routing, to))) / riverSpeedMS(routing.meanDischargeM3S[from]!);
}

// source: Clark's time-area method (1945), translation along the drainage tree. The annual runoff-to-rain ratio linearizes losses at each source.
export function runoffAt(routing: RiverRouting, radiusM: number, reach: number, along: number, moment: Moment, rainAt: RainForRunoff, lakeAt?: LakeReleaseAt): Answer<RunoffReading> {
  const start = routing.reachStarts[reach];
  if (start === undefined) return failed({ kind: 'outside-law', law: 'river runoff', says: 'Choose a surveyed river reach' });
  const { first, next } = upstream(routing);
  const destination = routing.downstream[start]!;
  const travelS = along * travelTimeS(routing, radiusM, start, destination);
  const waiting = [{ cell: start, travelS, share: 1 }];
  let runoffM3S = 0, upstreamCells = 0, longestTravelS = 0;
  while (waiting.length > 0) {
    const source = waiting.pop()!;
    if (++upstreamCells > routing.downstream.length) broken('a surveyed river has no upstream cycle');
    const storage = routing.submerged?.[source.cell];
    const leaves = moment - steps(source.travelS);
    if (storage) {
      if (storage !== SPILLING_OUTLET || !lakeAt)
        return failed({ kind: 'part-not-in-yet', what: 'dated release through lake storage' });
      const release = lakeAt(source.cell, leaves);
      if (!release.ok) return release;
      runoffM3S += source.share * release.value.releaseM3S;
      longestTravelS = Math.max(longestTravelS, source.travelS);
      continue;
    }
    const localRunoffM3S = routing.runoffM3S[source.cell]!;
    if (localRunoffM3S > 0) {
      const rain = rainAt(directionOf(routing, source.cell), leaves);
      if (!rain.ok) return rain;
      runoffM3S += localRunoffM3S * source.share * rain.value.rainToNormal;
      longestTravelS = Math.max(longestTravelS, source.travelS);
    }
    for (let feeder = first[source.cell]!; feeder >= 0; feeder = next[feeder]!) {
      if (!(routing.meanDischargeM3S[feeder]! > 0)) continue;
      const durationS = travelTimeS(routing, radiusM, feeder, source.cell);
      waiting.push({ cell: feeder, travelS: source.travelS + durationS, share: source.share * routing.throughShare[feeder]! });
    }
  }
  return succeeded({ runoffM3S, upstreamCells, longestTravelS });
}

export function readRunoff(world: WatersWorld, at: WatersFace['at'], query: WaterPlaceQuery, moment: Moment): Result<RiverRunoffReading, WatersFault> {
  const water = at(query, moment);
  if (!water.ok) return water;
  const { riverPlace, riverDischargeM3S } = water.value;
  if (!riverPlace || riverDischargeM3S === undefined) return failed({ kind: 'no-river-at-place', dir: query.dir });
  const routing = world.rainForRunoff && world.riverRouting?.();
  if (!routing || !world.rainForRunoff) {
    return failed({ kind: 'surface-forcing', cause: { kind: 'part-not-in-yet', what: 'storm runoff for this catchment' } });
  }
  const moved = runoffAt(routing, world.radiusM, riverPlace.reach, riverPlace.along, moment, world.rainForRunoff(routing.cellM), world.lakeReleaseAt);
  return moved.ok ? succeeded({ ...moved.value, seasonalDischargeM3S: riverDischargeM3S }) : failed({ kind: 'surface-forcing', cause: moved.error });
}
