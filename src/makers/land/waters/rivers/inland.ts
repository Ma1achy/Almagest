import { hypot, positivePower } from '../../../../core/math/det';
import { len, sub } from '../../../../core/math/vec';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { add, clamp, dot, noise, sat, scale, shown, smooth, unit } from '../../terrain/noise';
import type { SwellTrain } from '../light/spectrum';
import type { SpringWater } from '../face';
import type { InlandWaterHit } from '../sea/level';

export const RIVER_STRIDE = 10;
export const LAKE_STRIDE = 6;

// source: Leopold and Maddock 1953: half the width 2.4 Q^0.5 m and the depth 0.33 Q^0.38 m of a river that carries Q m3/s.
export const riverHalfWidthM = (dischargeM3S: number): number => 2.4 * Math.sqrt(Math.max(dischargeM3S, 0));
export const riverDepthM = (dischargeM3S: number): number => 0.33 * positivePower(dischargeM3S, 0.38);

export function riverSpeedMS(dischargeM3S: number, meanDischargeM3S = dischargeM3S): number {
  if (dischargeM3S <= 0) return 0;
  const meanDepthM = riverDepthM(meanDischargeM3S);
  const runningDepthM = riverDepthM(dischargeM3S);
  const wetHalfM = riverHalfWidthM(meanDischargeM3S) * Math.min(1, Math.sqrt(runningDepthM / meanDepthM));
  return clamp(dischargeM3S / Math.max(1, 2 * wetHalfM * runningDepthM * 2 / 3), 0, 6.5);
}

export function lakeEdgeM(placeM: Vector3, radiusM: number, seed: number): number {
  const l = radiusM * 0.8;
  return radiusM * (1 + 0.22 * noise(placeM[0] / l, placeM[1] / l, placeM[2] / l, seed));
}
export const lakeSeed = (worldSeed: number, lake: number): number => worldSeed + 720 + lake % 977;

export function bentPlaceM(placeM: Vector3, texelM: number, radiusM: number, seed: number): Vector3 {
  let b = placeM;
  for (const [l, a, k] of [[31000, 3600, 0], [8300, 1300, 5], [2300, 380, 10], [610, 90, 15]] as const) {
    const c = shown(l, texelM) * a;
    if (c > 0) b = add(b, [c * noise(placeM[0] / l, placeM[1] / l, placeM[2] / l, seed + 700 + k), c * noise(placeM[0] / l, placeM[1] / l, placeM[2] / l, seed + 701 + k), c * noise(placeM[0] / l, placeM[1] / l, placeM[2] / l, seed + 702 + k)]);
  }
  return scale(unit(b), radiusM);
}

export function directionOfRiver(riverM: Vector3, texelM: number, radiusM: number, seed: number, toleranceM: number): Vector3 {
  let placeM = riverM;
  // source: the channel survey in tests/unit/kinds/land/planet/living/ground/river-site.ts, 16 corrections by the residual.
  for (let i = 0; i < 16; i++) {
    const residualM = sub(riverM, bentPlaceM(placeM, texelM, radiusM, seed));
    if (len(residualM) < toleranceM) break;
    placeM = scale(unit(add(placeM, residualM)), radiusM);
  }
  return unit(placeM);
}

export interface InlandWaters {
  readonly seed: number;
  readonly radiusM: number;
  readonly rivers?: Float32Array;
  readonly lakes?: Float32Array;
  readonly spatialIndex?: { readonly cellsAcross: number; readonly start: Uint32Array; readonly list: Uint32Array };
  readonly closedBasinAt?: (dir: Vector3) => { readonly closed: boolean; readonly levelM: number; readonly salty: boolean; readonly spring?: SpringWater; readonly reachM?: number; readonly swells?: readonly SwellTrain[] } | undefined;
}

export const NO_INLAND: InlandWaterHit = { kind: 'none', baseLevelM: 0, baseDepthM: 0, dischargeM3S: 0, flowEastMS: 0, flowNorthMS: 0, salty: false, distanceToEdgeM: Infinity };

function cellAt(dir: Vector3, across: number): number {
  const x = Math.abs(dir[0]), y = Math.abs(dir[1]), z = Math.abs(dir[2]);
  const a = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
  const m = Math.abs(dir[a]!);
  const face = 2 * a + Number(dir[a]! < 0);
  const q = (v: number) => Math.min(across - 1, Math.max(0, Math.floor((v / m + 1) * across / 2)));
  return (face * across + q(dir[(a + 2) % 3]!)) * across + q(dir[(a + 1) % 3]!);
}

function nearbyIds(world: InlandWaters, dir: Vector3, all: number): Iterable<number> {
  const index = world.spatialIndex;
  if (!index) return Array.from({ length: all }, (_, i) => i);
  const cell = cellAt(dir, index.cellsAcross);
  return index.list.subarray(index.start[cell]!, index.start[cell + 1]!);
}

function riverSegment(rivers: Float32Array, id: number, bentM: Vector3, radiusM: number): { t: number; awayM: number; way: Vector3 } {
  const o = id * RIVER_STRIDE;
  const a = scale([rivers[o]!, rivers[o + 1]!, rivers[o + 2]!], radiusM);
  const ab = add(scale([rivers[o + 3]!, rivers[o + 4]!, rivers[o + 5]!], radiusM), scale(a, -1));
  const t = sat(dot(add(bentM, scale(a, -1)), ab) / Math.max(dot(ab, ab), 1));
  const delta = add(bentM, scale(unit(add(a, scale(ab, t))), -radiusM));
  return { t, awayM: hypot(delta[0], delta[1], delta[2]), way: ab };
}

export interface NearRiver { readonly segment: number; readonly t: number; readonly awayM: number; readonly meanDischargeM3S: number }

export function nearestRiver(world: InlandWaters, dir: Vector3, bentM: Vector3): NearRiver | undefined {
  const { rivers, radiusM } = world;
  const count = rivers ? Math.floor(rivers.length / RIVER_STRIDE) : 0;
  let near: NearRiver | undefined;
  for (const id of nearbyIds(world, dir, count)) {
    if (id >= count) continue;
    const { t, awayM } = riverSegment(rivers!, id, bentM, radiusM), o = id * RIVER_STRIDE;
    if (!near || awayM < near.awayM) near = { segment: id, t, awayM, meanDischargeM3S: rivers![o + 8]! + t * (rivers![o + 9]! - rivers![o + 8]!) };
  }
  return near;
}

export function inlandWaterAt(
  world: InlandWaters,
  dir: Vector3,
  east: Vector3,
  north: Vector3,
  bedAt: (d: Vector3) => number,
  footprintM: number,
  riverSwell = 1,
): { hit: InlandWaterHit; riverInfluenceShare: number } {
  const closed = world.closedBasinAt?.(dir);
  if (closed?.closed && closed.levelM > 0) {
    const bedM = bedAt(dir);
    if (bedM < closed.levelM) {
      return { hit: { ...NO_INLAND, kind: closed.spring ? 'pool' : 'closed-sea', spring: closed.spring, swells: closed.swells, baseLevelM: closed.levelM, baseDepthM: closed.levelM - bedM, salty: closed.salty, distanceToEdgeM: closed.reachM ?? 0 }, riverInfluenceShare: 0 };
    }
  }

  const { rivers, lakes, radiusM } = world;
  const riverCount = rivers ? Math.floor(rivers.length / RIVER_STRIDE) : 0;
  const lakeCount = lakes ? Math.floor(lakes.length / LAKE_STRIDE) : 0;
  const placeM = scale(dir, radiusM);
  const bentM = bentPlaceM(placeM, footprintM, radiusM, world.seed);
  let lake: InlandWaterHit | undefined, river: InlandWaterHit | undefined, riverInfluenceShare = 0;

  for (const id of nearbyIds(world, dir, riverCount + lakeCount)) {
    if (id < riverCount) {
      const r = rivers!, o = id * RIVER_STRIDE;
      const { t, awayM, way: ab } = riverSegment(r, id, bentM, radiusM);
      const meanDischargeM3S = r[o + 8]! + t * (r[o + 9]! - r[o + 8]!);
      const dischargeM3S = meanDischargeM3S * riverSwell;
      const halfM = riverHalfWidthM(meanDischargeM3S);
      const reachM = Math.max(6000, 18 * halfM);
      if (awayM < reachM) riverInfluenceShare = Math.max(riverInfluenceShare, smooth(reachM, halfM, awayM) * sat(dischargeM3S / 400));
      const awayRatio = awayM / halfM;
      const meanDepthM = riverDepthM(meanDischargeM3S);
      const depthM = awayM < halfM ? meanDepthM * (1 - awayRatio * awayRatio) : 0;
      if (depthM > 0 && (!river || depthM > river.baseDepthM)) {
        const runningDepthM = riverDepthM(dischargeM3S);
        const wetHalfM = halfM * Math.min(1, Math.sqrt(runningDepthM / meanDepthM));
        const speedMS = riverSpeedMS(dischargeM3S, meanDischargeM3S);
        const way = unit(ab);
        river = {
          kind: 'river', baseLevelM: r[o + 6]! + t * (r[o + 7]! - r[o + 6]!), baseDepthM: depthM,
          stageOffsetM: runningDepthM - meanDepthM, dischargeM3S, riverPlace: { reach: id, along: t },
          flowEastMS: speedMS * dot(way, east), flowNorthMS: speedMS * dot(way, north),
          salty: false, distanceToEdgeM: wetHalfM - awayM,
        };
      }
    } else if (id - riverCount < lakeCount) {
      const n = id - riverCount, o = n * LAKE_STRIDE, l = lakes!;
      const delta = add(bentM, scale([l[o]!, l[o + 1]!, l[o + 2]!], -radiusM));
      const awayM = hypot(delta[0], delta[1], delta[2]);
      const edgeM = lakeEdgeM(placeM, l[o + 3]!, lakeSeed(world.seed, n));
      const lakeRatio = awayM / edgeM;
      const depthM = awayM < edgeM ? l[o + 5]! * (1 - lakeRatio * lakeRatio * Math.sqrt(lakeRatio)) : 0;
      if (depthM > 0 && (!lake || depthM > lake.baseDepthM)) {
        lake = { ...NO_INLAND, kind: 'lake', baseLevelM: l[o + 4]!, baseDepthM: depthM, distanceToEdgeM: edgeM - awayM };
      }
    }
  }
  return { hit: lake ?? river ?? NO_INLAND, riverInfluenceShare };
}
