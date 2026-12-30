import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { DEFAULT_DEPTH_BAR, giantMeanAt, type GiantMean } from '../../../../makers/land/weather/giant/mean';
import type { GiantRecord } from '../../../../makers/land/weather/records';
import { molar } from '../../../../makers/land/planet-sites/living/record';
import type { PlanetFromBody } from '../../../../makers/land/planet-sites/living/of-body';
import { DAY, drift } from './flow';
import { FLOWS, KINDS, type KindName } from './kinds';
import { kindOf } from './look';
import { seededCirculation } from './circulation';

export { DEFAULT_DEPTH_BAR } from '../../../../makers/land/weather/giant/mean';

const records = new Map<KindName, GiantRecord>();
const seeded = new WeakMap<PlanetFromBody, GiantRecord>();
export function giantRecordOf(p: PlanetFromBody): GiantRecord {
  const kind = kindOf(p);
  if (!p.like && p.radiusM !== undefined) {
    const had = seeded.get(p);
    if (had) return had;
    const made = seededCirculation(p, p.radiusM, KINDS[kind], flowFor(kind));
    seeded.set(p, made);
    return made;
  }
  return designRecord(kind);
}

const flows = new Map<KindName, ReturnType<(typeof FLOWS)[KindName]>>();
function flowFor(kind: KindName) {
  const had = flows.get(kind);
  if (had) return had;
  const flow = FLOWS[kind]();
  flows.set(kind, flow);
  return flow;
}

function designRecord(kind: KindName): GiantRecord {
  const had = records.get(kind);
  if (had) return had;
  const K = KINDS[kind], flow = flowFor(kind);
  const made: GiantRecord = {
    name: kind,
    bandLats: K.bands.map(b => b[0]), bandClouds: K.bands.map(b => b[1]), bandDyes: K.bands.map(b => b[2]), bandRoughs: K.bands.map(b => b[3]),
    jetLats: flow.jets.map(j => j[0]), jetWinds: flow.jets.map(j => j[1]),
    reliefKm: K.relief || 12, metals: K.metals, ...K.far?.day && { day: K.far.day, night: K.far.night, shiftDeg: K.far.shift },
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

export const gasAt = (p: PlanetFromBody, d: Vector3, depthBar = DEFAULT_DEPTH_BAR): GasSample => ({
  kind: kindOf(p),
  ...giantMeanAt(giantRecordOf(p), { seed: p.seed, gravityMS2: p.gravity, warmthK: p.warmth, molarKg: molar(p.gases), locked: !!p.still }, d, depthBar),
});
