import { failed, succeeded, type Result } from '../../../../core/result';
import { insideAtDepth } from '../face';
import type { InsideFault, InsideProfile, MatterKind, Mineral, PhaseState } from '../records';
import { glowOf, holdersAt } from './holds';

export interface Place {
  readonly name: string;
  readonly matter: MatterKind;
  readonly mineral?: Mineral;
  readonly phase: PhaseState;
  readonly topDepthM: number;
  readonly bottomDepthM: number;
  readonly depthM: number;
  readonly pressurePa: number;
  readonly warmthK: number;
  readonly densityKgM3: number;
  readonly pullMs2: number;
  readonly flowMs: number;
  readonly glows: boolean;
  readonly glowPeakM: number;
  readonly holds: readonly string[];
}

export function placesInside(profile: InsideProfile): Result<readonly Place[], InsideFault> {
  const radiusM = profile.shape.meanRadiusM, places: Place[] = [];
  for (const zone of [...profile.zones].reverse()) {
    const topDepthM = Math.max(0, radiusM - zone.outerRadiusM), bottomDepthM = radiusM - zone.innerRadiusM;
    const depthM = (topDepthM + bottomDepthM) / 2;
    const found = insideAtDepth(profile, depthM);
    if (!found.ok) return failed(found.error);
    if (found.value.spacetime) continue;
    const { pressurePa, warmthK, densityKgM3, pullMs2, flowMs } = found.value;
    const glow = glowOf(warmthK);
    places.push({
      name: zone.name, matter: zone.matter, ...zone.mineral && { mineral: zone.mineral }, phase: zone.phase,
      topDepthM, bottomDepthM, depthM, pressurePa, warmthK, densityKgM3, pullMs2, flowMs,
      glows: glow.seen, glowPeakM: glow.peakM, holds: holdersAt(pressurePa, warmthK).map(holder => holder.name),
    });
  }
  return succeeded(places);
}
