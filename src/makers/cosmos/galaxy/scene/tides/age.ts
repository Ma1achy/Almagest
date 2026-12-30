import type { DeformationMap, MapSample } from './map';

export function tidalLogAgeYr(logAgeYr: number, map: DeformationMap, sample: MapSample): number {
  const tidal = sample.tidal ?? Number(sample.unbound);
  if (map.tailAgeYr <= 0 || tidal <= 0) return logAgeYr;
  // source: Almagest tidal stellar population law, formerly scene/tides/splat.ts.
  return Math.log10(10 ** logAgeYr + Math.min(1, 2 * tidal) * map.tailAgeYr);
}
