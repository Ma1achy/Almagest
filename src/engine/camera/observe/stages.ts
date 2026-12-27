export const STAGE_TAPS = {
  emission: 'emission',
  transport: 'transport',
  propagation: 'scene',
  telescope: 'optics',
  detector: 'detector',
  calibration: 'calibrated',
  display: 'display',
} as const;

export type SessionLinearTap =
  'tauV' | 'tauVColumn' | 'raster' | typeof STAGE_TAPS.propagation | typeof STAGE_TAPS.telescope | typeof STAGE_TAPS.calibration |
  RasterVariantTap;

export type RasterVariantTap = 'emissionNoDust' | 'lineHa' | 'lineHaObserved';
