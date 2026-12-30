import { observer } from '../../../../core/physics/light/cie';
import { planckUm } from '../../../../core/physics/light/planck';
import type { Pixels, Seconds } from '../../../../core/units';
import { ARCSEC_PER_RADIAN, PHOTOPIC_LM_PER_W, clampRange as clamp, type LightBand } from './input';
import type { FlashRecord } from './records';

// source: ISO 2720 / ISO 1230 guide number calibration K = 12.5 cd*s/m^2 at ISO 100
const METER_K_ISO100 = 12.5 / 100;
const DEFAULT_REFLECTANCE = 0.18;

// source: guide number 12 m at ISO 100, xenon flash 5600 K, 1/60 s sync
export const DEFAULT_XENON_FLASH: FlashRecord = {
  enabled: true,
  guideNumberM: 12,
  power: 1,
  kelvin: 5600,
  beamHalfAngleDeg: 45,
  bounce: 0,
  syncMaxS: 1 / 60,
};

export interface FlashResult {
  readonly radiance: Float32Array;
  readonly addedMeanWm2Sr: number;
  readonly litPixels: number;
}

export function applyFlashIllumination(
  radiance: Float32Array,
  depthM: Float32Array,
  albedo: Float32Array | null,
  width: Pixels,
  height: Pixels,
  bands: readonly LightBand[],
  pixelScaleArcsec: number,
  flash: FlashRecord | undefined,
  exposureS: Seconds,
): FlashResult {
  if (!flash || !flash.enabled || !(flash.power > 0) || !(flash.guideNumberM > 0)) {
    return { radiance, addedMeanWm2Sr: 0, litPixels: 0 };
  }

  const bandCount = bands.length;
  const pixelCount = width * height;
  const out = new Float32Array(radiance);
  const pulseDurationS = Math.max(exposureS, 1e-6);

  const rawSpectrum = bands.map(band => planckUm(band.wavelengthUm, flash.kelvin) * band.wavelengthUm * band.fractionalBandwidth);
  let photopicSum = 0;
  for (let b = 0; b < bandCount; b++) {
    const vLambda = Math.max(0.01, observer(bands[b]!.wavelengthUm * 1000)[1]);
    photopicSum += rawSpectrum[b]! * vLambda * PHOTOPIC_LM_PER_W;
  }
  const wm2SrPerCdM2ByBand = rawSpectrum.map(weight => (photopicSum > 0 ? weight / photopicSum : 0));

  const cx = (width - 1) * 0.5;
  const cy = (height - 1) * 0.5;
  const radPerPx = pixelScaleArcsec / ARCSEC_PER_RADIAN;
  const halfAngleRad = (clamp(flash.beamHalfAngleDeg, 5, 89) * Math.PI) / 180;
  const beamPower = Math.max(0.5, -Math.LN2 / Math.log(Math.max(0.05, Math.cos(halfAngleRad))));
  const bounce = clamp(flash.bounce, 0, 1);
  const gn2 = flash.guideNumberM * flash.guideNumberM * clamp(flash.power, 0, 1);

  let addedTotal = 0;
  let litPixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const distanceM = depthM[idx]!;
      if (!Number.isFinite(distanceM) || distanceM <= 0) continue;
      litPixels++;
      const angleRad = Math.hypot(x - cx, y - cy) * radPerPx;
      const cosTheta = Math.cos(Math.min(Math.PI * 0.499, angleRad));
      const directFalloff = Math.pow(Math.max(0, cosTheta), beamPower);
      const beam = directFalloff * (1 - bounce) + bounce * 0.55;
      const integratedCdSM2 = (METER_K_ISO100 * gn2 * beam) / (distanceM * distanceM);
      const meanCdM2 = integratedCdSM2 / pulseDurationS;
      const base = idx * bandCount;
      for (let b = 0; b < bandCount; b++) {
        const rho = albedo ? clamp(albedo[base + b]!, 0, 1) : DEFAULT_REFLECTANCE;
        const add = meanCdM2 * (rho / DEFAULT_REFLECTANCE) * wm2SrPerCdM2ByBand[b]!;
        out[base + b]! += add;
        addedTotal += add;
      }
    }
  }

  return { radiance: out, addedMeanWm2Sr: addedTotal / Math.max(1, pixelCount * bandCount), litPixels };
}
