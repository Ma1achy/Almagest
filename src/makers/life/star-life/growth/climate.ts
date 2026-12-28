import { balance, zonalT, type Climate, type ClimateIn } from '../../../land/terrain-processes/planet-surfaces/climate';
import type { StarLifeFace } from '../face';
import type { Vec3 } from './surface-noise';

// source: North 1975 / planet-surfaces/climate.ts Earth-like default EBM parameters (A = 203.3 W/m2, B = 2.09 W/m2/K, D = 0.6 W/m2/K).
export const EARTH_LIKE_CLIMATE_IN: ClimateIn = {
  flux: 1361,
  tilt: 23.44 * Math.PI / 180,
  A: 203.3,
  B: 2.09,
  D: 0.6,
  ocean: 0.71,
  clouds: 0.62,
  spin: 1,
};

export interface StarLifeClimateEffect {
  readonly unshadedFluxWm2: number;
  readonly dimmedFluxWm2: number;
  readonly seenCoverShare: number;
  readonly baseline: Climate;
  readonly dimmed: Climate;
  readonly meanTemperatureDropK: number;
  readonly equatorTemperatureDropK: number;
  readonly poleTemperatureDropK: number;
  readonly iceLineAdvanceDeg: number;
}

export function coolWorldThroughClimate(
  baseInput: ClimateIn,
  face: Pick<StarLifeFace, 'coverMean' | 'seenCoverFrom'>,
  planetDirectionFromStar: Vec3 = [1, 0, 0],
): StarLifeClimateEffect {
  const seenCoverShare = face.seenCoverFrom(planetDirectionFromStar);
  const unshadedFluxWm2 = baseInput.flux;
  const dimmedFluxWm2 = unshadedFluxWm2 * (1 - seenCoverShare);
  const baseline = balance(baseInput);
  const dimmed = balance({ ...baseInput, flux: dimmedFluxWm2 });
  return {
    unshadedFluxWm2,
    dimmedFluxWm2,
    seenCoverShare,
    baseline,
    dimmed,
    meanTemperatureDropK: baseline.mean - dimmed.mean,
    equatorTemperatureDropK: zonalT(baseline, 0) - zonalT(dimmed, 0),
    poleTemperatureDropK: zonalT(baseline, 0.98) - zonalT(dimmed, 0.98),
    iceLineAdvanceDeg: Math.max(0, baseline.iceLat - dimmed.iceLat),
  };
}
