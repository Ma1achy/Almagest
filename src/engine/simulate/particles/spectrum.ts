import { blackBodySurfaceWatts, TWELVE_BANDS, type BandId12 } from '../../../core/physics/light/spectrum/bands';
import { exitanceWm2 } from '../../../core/physics/light/stellar';

export interface ParticleThermalBand {
  readonly band: BandId12;
  readonly watts: number;
}

// source: Modest, Radiative Heat Transfer, 3rd ed. Greybody emissivity cancels from the ratio of band exitance to bolometric exitance.
export function particleThermalBands(temperatureK: number, emittedW: number): readonly ParticleThermalBand[] {
  const exitance = exitanceWm2(temperatureK);
  return TWELVE_BANDS.map(band => ({
    band: band.id,
    watts: emittedW * blackBodySurfaceWatts(band, temperatureK, 1).watts / exitance,
  }));
}
