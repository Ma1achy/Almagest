/**
 * Physical stage → output tap, in order. S owns emission and transport, O owns propagation
 * onwards. P profiles the same boundaries. These names reserve taps for training and readback,
 * without implying that RendererSession can already produce them.
 *
 * Target units per band on the sky grid are nMgy/arcsec² for extended light and integrated
 * nMgy for points. Transport accounts for absorbed energy once. O6 lenses background light
 * at constant surface brightness before O2 applies the unit-integral PSF to the whole scene.
 * O3 samples electrons/native pixel, O5 calibrates to signed nMgy/pixel then maps to unitless
 * display RGB. Readbacks carry flux unit and arcsec/pixel on their own grid. Exclude overlays.
 */
export const STAGE_TAPS = {
  emission: 'emission',
  transport: 'transport',
  propagation: 'scene',
  telescope: 'optics',
  detector: 'detector',
  calibration: 'calibrated',
  display: 'display',
} as const;

export type PhysicalStage = keyof typeof STAGE_TAPS;
export type StageTap = (typeof STAGE_TAPS)[PhysicalStage];

/** Raster, scene and optics share nMgy per render pixel. */
export type SessionLinearTap =
  'tauV' | 'tauVColumn' | 'raster' | typeof STAGE_TAPS.propagation | typeof STAGE_TAPS.telescope | typeof STAGE_TAPS.calibration |
  RasterVariantTap;

/** Raster readbacks with dust off (`emissionNoDust`) or Hα line only before and after extinction, in nMgy per render pixel. */
export type RasterVariantTap = 'emissionNoDust' | 'lineHa' | 'lineHaObserved';
