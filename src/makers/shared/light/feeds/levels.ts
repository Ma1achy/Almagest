import type { SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { emitterCandidate, emitterGives } from '../adapters/emit';
import { buildGivesReading, type EmissionPart, type GivesReading } from '../reading';
import type { AirWindowsRecord, Vec3 } from '../records';
import { sourcesForPlace } from '../sources/place';
import type { CandidateLightSource, EchoReflector, PlaceSourcesReading } from '../sources/records';
import type { LampSample } from '../tree';
import type { PlacedEmitter } from './gather';

export function placedToCandidates(emitters: readonly PlacedEmitter[]): CandidateLightSource[] {
  return emitters.map(item => emitterCandidate(item.record, item.positionAt, item.drivers, item.radiusM));
}

export function sumEmittersByLevel(
  parentAddress: string,
  emitters: readonly PlacedEmitter[],
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const parts: EmissionPart[] = [];
  let totalAreaM2 = 0;
  for (const item of emitters) {
    const g = emitterGives(item.record, moment, band, item.drivers);
    if (!g.ok) return g;
    totalAreaM2 += g.value.areaM2;
    for (const part of g.value.parts) {
      parts.push({ ...part, name: `${item.record.address}: ${part.name}` });
    }
  }
  return buildGivesReading({
    address: parentAddress,
    family: emitters[0]?.record.family ?? 'ground',
    band,
    moment,
    areaM2: totalAreaM2,
    parts,
    darkBecause: `Dark, because none of the ${emitters.length} emitters under '${parentAddress}' shine in '${band.id}'`,
  });
}

export interface NightViewQuery {
  readonly name: string;
  readonly observerPositionM: Vec3;
  readonly sample: LampSample;
  readonly observerNormal?: Vec3;
  readonly airAbove?: AirWindowsRecord;
  readonly reflectors?: readonly EchoReflector[];
}

export interface NightViewResult {
  readonly name: string;
  readonly reading: PlaceSourcesReading;
  readonly beamCount: number;
  readonly restCount: number;
  readonly packedIrradianceWm2: number;
  readonly relativePacketError: number;
}

export function evaluateNightView(
  emitters: readonly PlacedEmitter[],
  view: NightViewQuery,
  moment: Moment,
  band: SpectralBand,
): Result<NightViewResult, LightFault> {
  const candidates = placedToCandidates(emitters);
  const reading = sourcesForPlace({
    observerPositionM: view.observerPositionM,
    observerNormal: view.observerNormal,
    airAbove: view.airAbove,
    reflectors: view.reflectors,
    sample: view.sample,
    candidates,
    moment,
    band,
    maxStrong: Math.max(8, candidates.length),
  });
  if (!reading.ok) return reading;
  const lamps = reading.value.lamps!;
  const packedIrradianceWm2 = lamps.beams.reduce((sum, b) => sum + b.irradianceWm2, lamps.rest.irradianceWm2);
  const total = reading.value.totalIrradianceWm2;
  const relativePacketError = total > 0 ? Math.abs(packedIrradianceWm2 - total) / total : 0;
  return succeeded({
    name: view.name,
    reading: reading.value,
    beamCount: lamps.beams.length,
    restCount: lamps.rest.count,
    packedIrradianceWm2,
    relativePacketError,
  });
}

export function compareNightAcrossViews(
  parentAddress: string,
  emitters: readonly PlacedEmitter[],
  views: readonly NightViewQuery[],
  moment: Moment,
  band: SpectralBand,
): Result<{
  readonly intrinsicSumWatts: number;
  readonly levelSumWatts: number;
  readonly views: readonly NightViewResult[];
}, LightFault> {
  let intrinsicSumWatts = 0;
  for (const item of emitters) {
    const g = emitterGives(item.record, moment, band, item.drivers);
    if (!g.ok) return g;
    intrinsicSumWatts += g.value.totalWatts;
  }
  const agg = sumEmittersByLevel(parentAddress, emitters, moment, band);
  if (!agg.ok) return agg;

  const viewResults: NightViewResult[] = [];
  for (const view of views) {
    const res = evaluateNightView(emitters, view, moment, band);
    if (!res.ok) return res;
    viewResults.push(res.value);
  }
  return succeeded({
    intrinsicSumWatts,
    levelSumWatts: agg.value.totalWatts,
    views: viewResults,
  });
}
