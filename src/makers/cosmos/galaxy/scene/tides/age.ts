import * as det from '../../../../../core/math/det';
import type { DeformationMap, MapSample } from './map';

export function tidalLogAgeYr(logAgeYr: number, map: DeformationMap, sample: MapSample): number {
  const tidal = sample.tidal ?? Number(sample.unbound);
  if (map.tailAgeYr <= 0 || tidal <= 0) return logAgeYr;
  // source: Almagest tidal stellar population law.
  return det.log10(det.pow10(logAgeYr) + Math.min(1, 2 * tidal) * map.tailAgeYr);
}
