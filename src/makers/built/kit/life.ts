import { elapsedYearsBetweenMoments } from '../space-works/units';
import { sealedShare } from './exposure';
import { failed, succeeded, type Result } from '../../../core/result';
import { seconds, type Moment } from '../../../universe/time/clock';
import type { VehicleMaterial } from './parts';

export type LifeEvent =
  | { readonly kind: 'mended'; readonly moment: Moment; readonly restoredM: number }
  | { readonly kind: 'abandoned' | 'broken-up' | 'sunk'; readonly moment: Moment };

export interface Exposure {
  readonly from: Moment;
  readonly until: Moment;
  readonly materialLossMultiplier: number;
  readonly wearMPerS: number;
  readonly growthCoverPerS: number;
}

export interface VehicleHistory {
  readonly built: Moment;
  readonly minimumThicknessM: number;
  readonly seal?: { readonly pressurePa: number; readonly halfLifeYears: number };
  readonly events: readonly LifeEvent[];
  readonly exposure: readonly Exposure[];
}

export interface VehicleAge {
  readonly state: 'unbuilt' | 'working' | 'mended' | 'worn' | 'abandoned' | 'broken-up' | 'sunk';
  readonly bearingThicknessM: number;
  readonly pressurePa?: number;
  readonly overgrownShare: number;
}

export function ageVehicle(
  material: VehicleMaterial, history: VehicleHistory, moment: Moment,
): Result<VehicleAge, { readonly kind: 'invalid-vehicle-history'; readonly says: string }> {
  const { built, minimumThicknessM, events, exposure } = history;
  const { seal } = history;
  if (seal && (!Number.isFinite(seal.pressurePa) || seal.pressurePa < 0 || !Number.isFinite(seal.halfLifeYears) || seal.halfLifeYears <= 0))
    return failed({ kind: 'invalid-vehicle-history', says: 'Use a nonnegative pressure and a positive seal half-life.' });
  const ordered = [...exposure].sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
  if (!Number.isFinite(material.thicknessM) || !Number.isFinite(material.lossMPerS) || material.lossMPerS < 0 ||
      !(minimumThicknessM > 0 && minimumThicknessM <= material.thicknessM) ||
      events.some(event => event.moment < built || event.kind === 'mended' && !(Number.isFinite(event.restoredM) && event.restoredM > 0)) ||
      ordered.some((item, i) => item.from < built || item.from >= item.until || i > 0 && ordered[i - 1]!.until !== item.from ||
        ![item.materialLossMultiplier, item.wearMPerS, item.growthCoverPerS].every(n => Number.isFinite(n) && n >= 0)))
    return failed({ kind: 'invalid-vehicle-history', says: 'Use chronological maintenance and a contiguous series of measured exposures.' });
  if (moment < built) return succeeded({ state: 'unbuilt', bearingThicknessM: 0, overgrownShare: 0 });
  if (moment > built && (ordered[0]?.from !== built || ordered.at(-1)!.until < moment))
    return failed({ kind: 'invalid-vehicle-history', says: 'Exposure is needed from construction through the requested date.' });

  let left: Moment | undefined;
  let state: VehicleAge['state'] = 'working';
  let bearingThicknessM = material.thicknessM;
  let overgrownShare = 0;
  let before = built;
  let exposureIndex = 0;
  const ageUntil = (until: Moment) => {
    while (before < until) {
      const item = ordered[exposureIndex]!;
      const end = item.until < until ? item.until : until;
      const durationS = seconds(end - before);
      const wearMPerS = state === 'abandoned' || state === 'sunk' ? 0 : item.wearMPerS;
      bearingThicknessM = Math.max(0, bearingThicknessM - (material.lossMPerS * item.materialLossMultiplier + wearMPerS) * durationS);
      if (state === 'abandoned' || state === 'sunk') overgrownShare = Math.min(1, overgrownShare + item.growthCoverPerS * durationS);
      before = end;
      if (end === item.until) exposureIndex++;
    }
  };
  const timeline = events.filter(event => event.moment <= moment)
    .sort((a, b) => a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0);
  for (const [i, event] of timeline.entries()) {
    if (i > 0 && timeline[i - 1]!.moment === event.moment || state === 'broken-up' || state === 'sunk' && event.kind !== 'broken-up' ||
        state === 'abandoned' && event.kind === 'mended')
      return failed({ kind: 'invalid-vehicle-history', says: 'Give events distinct dates and account for recovery before repairing a lost vehicle.' });
    ageUntil(event.moment);
    state = event.kind;
    if ((state === 'abandoned' || state === 'sunk') && left === undefined) left = event.moment;
    if (event.kind === 'mended') bearingThicknessM = Math.min(material.thicknessM, bearingThicknessM + event.restoredM);
    if (event.kind === 'broken-up') return succeeded({ state, bearingThicknessM: 0, overgrownShare: 0 });
  }
  ageUntil(moment);
  if ((state === 'working' || state === 'mended') && bearingThicknessM < minimumThicknessM) state = 'worn';
  if (!seal) return succeeded({ state, bearingThicknessM, overgrownShare });
  const years = left === undefined ? 0 : elapsedYearsBetweenMoments(left, moment);
  const pressurePa = bearingThicknessM > 0 ? seal.pressurePa * sealedShare(years, seal.halfLifeYears) : 0;
  return succeeded({ state, bearingThicknessM, overgrownShare, pressurePa });
}
