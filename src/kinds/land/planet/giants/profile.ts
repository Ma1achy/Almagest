import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { DEFAULT_DEPTH_BAR, giantMeanAt, type GiantMean } from '../../../../makers/land/weather/giant-mean';
import type { GiantRecord } from '../../../../makers/land/weather/records';
import { molar, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { DAY, drift } from './flow';
import { FLOWS, KINDS, type KindName } from './kinds';
import { kindOf } from './look';

export { DEFAULT_DEPTH_BAR } from '../../../../makers/land/weather/giant-mean';

const records = new Map<KindName, GiantRecord>();
export function giantRecordOf(p: Planet): GiantRecord {
  const kind = kindOf(p), had = records.get(kind);
  if (had) return had;
  const K = KINDS[kind], flow = FLOWS[kind]();
  const made: GiantRecord = {
    name: kind,
    bandLats: K.bands.map(b => b[0]), bandClouds: K.bands.map(b => b[1]), bandDyes: K.bands.map(b => b[2]), bandRoughs: K.bands.map(b => b[3]),
    jetLats: flow.jets.map(j => j[0]), jetWinds: flow.jets.map(j => j[1]),
    reliefKm: K.relief || 12, ...K.far?.day && { day: K.far.day, night: K.far.night, shiftDeg: K.far.shift },
    deformationRadiusM: flow.Ld,
    waves: K.waves.map(([lat, wide, much, count, driftRadS]) => ({ latRad: lat, wideRad: wide, northMS: much / (wide * flow.R), count, driftRadS })),
    vortices: flow.vortices.map(([lonDeg, latDeg, radiusM, aspectRatio, speedMS], k) =>
      ({ lonDeg, latDeg, radiusM, aspectRatio, peakSpeedMS: Math.abs(speedMS), driftDegPerDay: drift(flow, k, DAY), anticyclonic: speedMS > 0 })),
    stormsPerDay: flow.storms, stormLifeDays: flow.stormLife, stormRadiiM: flow.stormR,
    stormLats: flow.stormLat?.map(x => x[0]) ?? [-90, 90], stormWeights: flow.stormLat?.map(x => x[1]) ?? [1, 1],
  };
  records.set(kind, made);
  return made;
}

export interface GasSample extends GiantMean { kind: KindName }

export const gasAt = (p: Planet, d: Vector3, depthBar = DEFAULT_DEPTH_BAR): GasSample => ({
  kind: kindOf(p),
  ...giantMeanAt(giantRecordOf(p), { seed: p.seed, gravityMS2: p.gravity, warmthK: p.warmth, molarKg: molar(p.gases), locked: !!p.still }, d, depthBar),
});
