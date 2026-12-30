import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { dot, scale, unit } from '../../terrain/noise';
import { bentPlaceM, nearestRiver, riverHalfWidthM, type InlandWaters } from '../rivers/inland';
import { bedOfSlope } from './banks-of-slope';
import { braids, hydraulicsOf, movedStoneM, type Hydraulics } from './hydraulics';
import { wetness } from './section';

export interface ChannelReading extends Hydraulics {
  readonly levelM: number;
  readonly acrossM: number;
  readonly middleStoneM: number;
  readonly movedStoneM: number;
  readonly braided: boolean;
  readonly overWaterM: number;
  readonly wetness: number;
}

export interface ChannelPlace {
  readonly dir: Vector3;
  readonly footprintM: number;
  readonly groundM: number;
  readonly gravityMS2: number;
  readonly warmthK: number;
  readonly liquidDensityKgM3: number;
}

// source: rock 2650 kg/m3; below 200 K the bed is water ice, 917 kg/m3.
const bedDensityKgM3 = (warmthK: number): number => warmthK < 200 ? 917 : 2650;

export function channelAt(world: InlandWaters, place: ChannelPlace): ChannelReading | undefined {
  const { dir } = place, { radiusM } = world;
  const bent = bentPlaceM(scale(dir, radiusM), place.footprintM, radiusM, world.seed);
  const found = nearestRiver(world, dir, bent);
  if (!found) return undefined;
  const { segment, t, awayM, meanDischargeM3S } = found, r = world.rivers!, o = segment * 10;
  const a = scale([r[o]!, r[o + 1]!, r[o + 2]!], radiusM), b = scale([r[o + 3]!, r[o + 4]!, r[o + 5]!], radiusM);
  const ab: Vector3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const longM = Math.sqrt(dot(ab, ab)), slope = Math.max((r[o + 6]! - r[o + 7]!) / Math.max(longM, 1), 2e-5);
  const bed = bedOfSlope(slope);
  const flow = hydraulicsOf(meanDischargeM3S, slope, bed.d84M, place.gravityMS2, 2 * riverHalfWidthM(meanDischargeM3S));
  const levelM = r[o + 6]! + t * (r[o + 7]! - r[o + 6]!), way = unit(ab);
  const off: Vector3 = [bent[0] - a[0], bent[1] - a[1], bent[2] - a[2]];
  const side = dot([way[1] * off[2] - way[2] * off[1], way[2] * off[0] - way[0] * off[2], way[0] * off[1] - way[1] * off[0]], dir);
  const overWaterM = place.groundM - levelM;
  return {
    ...flow, levelM, acrossM: side < 0 ? -awayM : awayM, middleStoneM: bed.middleStoneM,
    movedStoneM: movedStoneM(flow, bedDensityKgM3(place.warmthK) / place.liquidDensityKgM3 - 1),
    braided: braids(flow), overWaterM, wetness: wetness(overWaterM),
  };
}
