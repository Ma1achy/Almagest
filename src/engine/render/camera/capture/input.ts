import { lightSpeedUmS, planckJs } from '../../../../core/physics/constants';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Degrees, Kelvin, Metres, Millimetres, Pixels, Seconds } from '../../../../core/units';

// source: 1 arcsec = pi / 648000 rad
export const ARCSEC_PER_RADIAN = 648000 / Math.PI;
export const STERADIANS_PER_ARCSEC2 = (Math.PI / 648000) ** 2;
// source: CIE 1924 / SI 2019 luminous efficacy of 555 nm radiation (lm/W)
export const PHOTOPIC_LM_PER_W = 683;
// source: Bessell V zero point (1 nMgy/arcsec^2 = 22.5 mag/arcsec^2 in cd/m^2)
export const CD_M2_PER_NMGY_ARCSEC2 = 1.08864e-4;

export type RadianceUnit = 'W/(m^2*sr)' | 'nMgy/arcsec^2';

export interface LightBand {
  readonly id: string;
  readonly wavelengthUm: number;
  readonly fractionalBandwidth: number;
  readonly label?: string;
}

export interface LightPointSource {
  readonly id?: string;
  readonly xPx: Pixels;
  readonly yPx: Pixels;
  readonly fluxByBand: readonly number[];
  readonly depthM: Metres;
  readonly motionPx?: readonly [dxPerS: number, dyPerS: number];
}

export interface AtmosphereConditions {
  readonly seeingArcsec: number;
  readonly airMass: number;
  readonly extinctionMagPerAirMass?: readonly number[];
  readonly cloudTransmission?: number;
  readonly dustOpticalDepth?: number;
  readonly skyRadianceByBand?: readonly number[];
  readonly ambientC?: number;
  readonly windShakeArcsec?: number;
}

export interface LightPictureGeometry {
  readonly unit?: RadianceUnit;
  readonly depthM?: Float32Array;
  readonly motionPx?: Float32Array;
  readonly albedo?: Float32Array;
  readonly focalLengthMm?: Millimetres;
  readonly sensorWidthMm?: Millimetres;
  readonly sensorHeightMm?: Millimetres;
  readonly points?: readonly LightPointSource[];
  readonly atmosphere?: AtmosphereConditions;
  readonly seed?: number;
  readonly momentS?: Seconds;
}

export interface LinearLightPicture extends LightPictureGeometry {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly bands: readonly LightBand[];
  readonly radiance: Float32Array;
  readonly pixelScaleArcsec: number;
  readonly sunElevationDeg?: Degrees;
  readonly skyTemperatureK?: Kelvin;
}

export interface ValidLightPicture {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly bands: readonly LightBand[];
  readonly radianceWm2Sr: Float32Array;
  readonly depthM: Float32Array;
  readonly motionPx: Float32Array;
  readonly albedo: Float32Array | null;
  readonly pixelScaleArcsec: number;
  readonly focalLengthMm: Millimetres | undefined;
  readonly sensorWidthMm: Millimetres | undefined;
  readonly sensorHeightMm: Millimetres | undefined;
  readonly points: readonly LightPointSource[];
  readonly atmosphere: AtmosphereConditions | undefined;
  readonly seed: number;
  readonly momentS: Seconds;
}

export type CaptureFault =
  | { readonly kind: 'invalid-picture'; readonly why: string }
  | { readonly kind: 'invalid-instrument'; readonly why: string }
  | { readonly kind: 'outside-law'; readonly law: string; readonly says: string }
  | { readonly kind: 'part-not-in-yet'; readonly what: string };

export function bandWidthHzOf(band: LightBand): number {
  return (lightSpeedUmS / band.wavelengthUm) * band.fractionalBandwidth;
}

export function clampRange(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function wm2SrPerNmgyArcsec2(band: LightBand): number {
  return (W_M2_HZ_PER_NMGY / STERADIANS_PER_ARCSEC2) * bandWidthHzOf(band);
}

export function nmgyArcsec2ToWm2Sr(nmgyPerArcsec2: number, band: LightBand): number {
  return nmgyPerArcsec2 * wm2SrPerNmgyArcsec2(band);
}

export function wm2SrToNmgyArcsec2(wattsPerM2Sr: number, band: LightBand): number {
  return wattsPerM2Sr / wm2SrPerNmgyArcsec2(band);
}

export function photonsPerM2SrS(wattsPerM2Sr: number, wavelengthUm: number): number {
  const frequencyHz = lightSpeedUmS / wavelengthUm;
  return wattsPerM2Sr / (planckJs * frequencyHz);
}

export function bandPhotonsFromNmgy(nmgy: number, band: LightBand): number {
  return (nmgy * W_M2_HZ_PER_NMGY * band.fractionalBandwidth) / planckJs;
}

export const DEFAULT_VISIBLE_BANDS: readonly [LightBand, LightBand, LightBand] = [
  { id: 'visible.r', wavelengthUm: 0.625, fractionalBandwidth: 0.2, label: '625 nm' },
  { id: 'visible.g', wavelengthUm: 0.545, fractionalBandwidth: 0.2, label: '545 nm' },
  { id: 'visible.b', wavelengthUm: 0.46, fractionalBandwidth: 0.2, label: '460 nm' },
];

export function validateLightPicture(picture: LinearLightPicture): Result<ValidLightPicture, CaptureFault> {
  const { width, height, bands, radiance, pixelScaleArcsec } = picture;
  if (!Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1) {
    return failed({ kind: 'invalid-picture', why: 'Use positive whole pixel dimensions width and height.' });
  }
  if (!bands.length || bands.some(band => !(band.wavelengthUm > 0 && Number.isFinite(band.wavelengthUm) &&
      band.fractionalBandwidth > 0 && Number.isFinite(band.fractionalBandwidth)))) {
    return failed({ kind: 'invalid-picture', why: 'Supply at least one band with positive finite wavelength and bandwidth.' });
  }
  const bandCount = bands.length;
  const pixelCount = width * height;
  if (radiance.length !== pixelCount * bandCount) {
    return failed({ kind: 'invalid-picture', why: `Expected ${pixelCount * bandCount} radiance samples for ${width}x${height}x${bandCount}.` });
  }
  if (!(pixelScaleArcsec > 0 && Number.isFinite(pixelScaleArcsec))) {
    return failed({ kind: 'invalid-picture', why: 'Supply a positive finite pixelScaleArcsec.' });
  }
  if (picture.depthM && picture.depthM.length !== pixelCount) {
    return failed({ kind: 'invalid-picture', why: `Expected ${pixelCount} depthM samples.` });
  }
  if (picture.motionPx && picture.motionPx.length !== pixelCount * 2) {
    return failed({ kind: 'invalid-picture', why: `Expected ${pixelCount * 2} motionPx samples.` });
  }
  if (picture.albedo && picture.albedo.length !== pixelCount * bandCount) {
    return failed({ kind: 'invalid-picture', why: `Expected ${pixelCount * bandCount} albedo samples.` });
  }

  const unit = picture.unit ?? 'W/(m^2*sr)';
  const scale = bands.map(band => (unit === 'nMgy/arcsec^2' ? wm2SrPerNmgyArcsec2(band) : 1));
  const radianceWm2Sr = new Float32Array(radiance.length);
  for (let i = 0; i < pixelCount; i++) {
    const base = i * bandCount;
    for (let b = 0; b < bandCount; b++) {
      const raw = radiance[base + b]!;
      if (!Number.isFinite(raw) || raw < 0) {
        return failed({ kind: 'invalid-picture', why: `Nonnegative finite radiance required at pixel ${i}, band ${b}.` });
      }
      radianceWm2Sr[base + b] = raw * scale[b]!;
    }
  }

  const depthM = new Float32Array(pixelCount);
  if (picture.depthM) {
    for (let i = 0; i < pixelCount; i++) {
      const distance = picture.depthM[i]!;
      if (Number.isNaN(distance) || distance <= 0) {
        return failed({ kind: 'invalid-picture', why: `Positive depthM (or Infinity) required at pixel ${i}.` });
      }
      depthM[i] = distance;
    }
  } else {
    depthM.fill(Infinity);
  }

  const motionPx = picture.motionPx ? new Float32Array(picture.motionPx) : new Float32Array(pixelCount * 2);
  for (let i = 0; i < motionPx.length; i++) {
    if (!Number.isFinite(motionPx[i]!)) {
      return failed({ kind: 'invalid-picture', why: `Finite motionPx required at entry ${i}.` });
    }
  }

  const points: LightPointSource[] = [];
  if (picture.points) {
    for (const point of picture.points) {
      if (point.fluxByBand.length !== bandCount || !Number.isFinite(point.xPx) || !Number.isFinite(point.yPx) ||
          Number.isNaN(point.depthM) || point.depthM <= 0) {
        return failed({ kind: 'invalid-picture', why: 'Point source needs finite position, positive depth and one flux per band.' });
      }
      const fluxByBand = point.fluxByBand.map((value, bandIndex) => {
        if (!Number.isFinite(value) || value < 0) return -1;
        return unit === 'nMgy/arcsec^2'
          ? (value * W_M2_HZ_PER_NMGY * bandWidthHzOf(bands[bandIndex]!))
          : value;
      });
      if (fluxByBand.some(value => value < 0)) {
        return failed({ kind: 'invalid-picture', why: 'Point source flux must be finite and nonnegative.' });
      }
      points.push({ ...point, fluxByBand });
    }
  }

  const atmosphere = picture.atmosphere
    ? {
        ...picture.atmosphere,
        skyRadianceByBand: picture.atmosphere.skyRadianceByBand
          ? picture.atmosphere.skyRadianceByBand.map((value, bandIndex) => value * scale[bandIndex]!)
          : undefined,
      }
    : undefined;

  return succeeded({
    width,
    height,
    bands,
    radianceWm2Sr,
    depthM,
    motionPx,
    albedo: picture.albedo ? new Float32Array(picture.albedo) : null,
    pixelScaleArcsec,
    focalLengthMm: picture.focalLengthMm,
    sensorWidthMm: picture.sensorWidthMm,
    sensorHeightMm: picture.sensorHeightMm,
    points,
    atmosphere,
    seed: picture.seed ?? 1,
    momentS: picture.momentS ?? 0,
  });
}

export interface FrameLightBuffer extends LightPictureGeometry {
  readonly width: Pixels;
  readonly height: Pixels;
  readonly packedRgba?: Float32Array;
  readonly planarBands?: readonly Float32Array[];
  readonly bandWavelengthsUm?: readonly number[];
  readonly bandFractionalWidths?: readonly number[];
  readonly bandIds?: readonly string[];
  readonly fovYDeg?: Degrees;
  readonly pixelScaleArcsec?: number;
}

export function adaptFramePicture(frame: FrameLightBuffer): Result<LinearLightPicture, CaptureFault> {
  const { width, height } = frame;
  if (!Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1) {
    return failed({ kind: 'invalid-picture', why: 'Frame buffer needs positive whole width and height.' });
  }
  const pixelCount = width * height;
  const bandWavelengthsUm = frame.bandWavelengthsUm ?? DEFAULT_VISIBLE_BANDS.map(band => band.wavelengthUm);
  const bandFractionalWidths = frame.bandFractionalWidths ?? bandWavelengthsUm.map(() => 0.2);
  const bands: LightBand[] = bandWavelengthsUm.map((wavelengthUm, index) => ({
    id: frame.bandIds?.[index] ?? `frame.band.${index}`,
    wavelengthUm,
    fractionalBandwidth: bandFractionalWidths[index] ?? 0.2,
  }));
  const bandCount = bands.length;

  let radiance: Float32Array;
  if (frame.planarBands) {
    if (frame.planarBands.length !== bandCount) {
      return failed({ kind: 'invalid-picture', why: 'Planar band count must match bandWavelengthsUm.' });
    }
    radiance = new Float32Array(pixelCount * bandCount);
    for (let b = 0; b < bandCount; b++) {
      const plane = frame.planarBands[b]!;
      if (plane.length !== pixelCount) {
        return failed({ kind: 'invalid-picture', why: `Planar band ${b} has wrong length ${plane.length}.` });
      }
      for (let i = 0; i < pixelCount; i++) radiance[i * bandCount + b] = Math.max(0, plane[i]!);
    }
  } else if (frame.packedRgba) {
    if (frame.packedRgba.length !== pixelCount * 4) {
      return failed({ kind: 'invalid-picture', why: `Expected ${pixelCount * 4} floats in packedRgba.` });
    }
    if (bandCount > 4) {
      return failed({ kind: 'invalid-picture', why: 'packedRgba carries at most 4 bands; use planarBands for more.' });
    }
    radiance = new Float32Array(pixelCount * bandCount);
    for (let i = 0; i < pixelCount; i++) {
      for (let b = 0; b < bandCount; b++) radiance[i * bandCount + b] = Math.max(0, frame.packedRgba[i * 4 + b]!);
    }
  } else {
    return failed({ kind: 'invalid-picture', why: 'Provide packedRgba or planarBands from the linear frame.' });
  }

  let pixelScaleArcsec = frame.pixelScaleArcsec;
  if (pixelScaleArcsec === undefined) {
    if (frame.fovYDeg && frame.fovYDeg > 0 && frame.fovYDeg < 180) {
      const focalPx = height / (2 * Math.tan((frame.fovYDeg * Math.PI) / 360));
      pixelScaleArcsec = ARCSEC_PER_RADIAN / focalPx;
    } else if (frame.focalLengthMm && frame.sensorHeightMm && frame.focalLengthMm > 0 && frame.sensorHeightMm > 0) {
      pixelScaleArcsec = (frame.sensorHeightMm / height / frame.focalLengthMm) * ARCSEC_PER_RADIAN;
    } else {
      return failed({ kind: 'invalid-picture', why: 'Provide pixelScaleArcsec, fovYDeg, or focalLengthMm and sensorHeightMm.' });
    }
  }

  return succeeded({
    width,
    height,
    bands,
    radiance,
    unit: frame.unit ?? 'W/(m^2*sr)',
    depthM: frame.depthM,
    motionPx: frame.motionPx,
    albedo: frame.albedo,
    pixelScaleArcsec,
    focalLengthMm: frame.focalLengthMm,
    sensorWidthMm: frame.sensorWidthMm,
    sensorHeightMm: frame.sensorHeightMm,
    points: frame.points,
    atmosphere: frame.atmosphere,
    seed: frame.seed,
    momentS: frame.momentS,
  });
}
