import { astronomicalUnitM } from '../../../../core/physics/constants';
import { irradianceWm2 } from '../../../../core/physics/light/stellar';
import { failed, succeeded, type Result } from '../../../../core/result';
import { share, type Common } from '../../../../universe/common';
import { buildStageTimeline, type TimelinePoint } from '../debug';
import type { StarHost } from '../spread/host';
import { coolWorldThroughClimate, EARTH_LIKE_CLIMATE_IN } from './climate';
import { seenCoverFromDirection } from './cover';

export interface CooledWorld { readonly id: string; readonly meanK: number; readonly coldByK: number; readonly iceAdvanceDeg: number }
export interface HistoryPoint extends TimelinePoint { readonly lightLostW: number; readonly worlds: readonly CooledWorld[] }
export type HistoryFault = { readonly kind: 'imagined-life-off' } | { readonly kind: 'no-host' };

export const MOST_HISTORY_POINTS = 101;

export function infectedHistory(host: StarHost, how: Common, years: number, points: number): Result<readonly HistoryPoint[], HistoryFault> {
  if (!(share(how.imagined) > 0)) return failed({ kind: 'imagined-life-off' });
  const count = Math.min(MOST_HISTORY_POINTS, Math.max(2, Math.floor(points)));
  const told = buildStageTimeline({ host, seed: host.starSeed, isHomeBalance: false, years: Array.from({ length: count }, (_, i) => years * i / (count - 1)) });
  if (!told.length) return failed({ kind: 'no-host' });
  const wet = host.worlds.filter(world => world.hasLiquidWater);
  return succeeded(told.map(point => ({
    ...point,
    lightLostW: host.luminosityW * point.coverMean,
    worlds: wet.map(world => {
      // source: the climate of an Earth at this world's light, the only air whose numbers are in
      const flux = irradianceWm2(host.luminosityW, world.orbitAu * astronomicalUnitM);
      const cooled = coolWorldThroughClimate({ ...EARTH_LIKE_CLIMATE_IN, flux }, { coverMean: point.coverMean, seenCoverFrom: from => seenCoverFromDirection(from, point.coverMean, 0, host.starSeed) });
      return { id: world.id, meanK: cooled.dimmed.mean, coldByK: cooled.meanTemperatureDropK, iceAdvanceDeg: cooled.iceLineAdvanceDeg };
    }),
  })));
}
