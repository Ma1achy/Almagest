import { pixelFootprint } from '../../../../../core/math/geometry/projection';
import { astronomicalUnitM } from '../../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { Metres, Pixels, Radians } from '../../../../../core/units';

export type GlassPresetId =
  | 'eye'
  | 'amateur'
  | 'observatory'
  | 'giant'
  | 'space'
  | 'array'
  | 'enough'
  | 'unlimited';

export interface GlassPreset {
  readonly id: GlassPresetId;
  readonly label: string;
  readonly apertureM: Metres | null;
  readonly seeingArcsec: number;
  readonly fillShare: number;
  readonly diffraction: boolean;
  readonly noise: boolean;
  readonly slider: number;
}

export interface GlassSetting {
  readonly preset: GlassPresetId;
  readonly apertureM?: Metres;
  readonly seeingArcsec?: number;
  readonly fillShare?: number;
  readonly wavelengthUm?: number;
  readonly slider?: number;
}

export interface GlassReading {
  readonly preset: GlassPresetId;
  readonly label: string;
  readonly apertureM: Metres;
  readonly neededApertureM: Metres;
  readonly wavelengthUm: number;
  readonly diffractionRad: Radians;
  readonly seeingRad: Radians;
  readonly resolutionRad: Radians;
  readonly resolutionPx: Pixels;
  readonly pixelAngleRad: Radians;
  readonly effectivePixelRad: Radians;
  readonly glassLimited: boolean;
  readonly collectingAreaM2: number;
  readonly diffraction: boolean;
  readonly noise: boolean;
}

export type DetailMedium =
  | 'warm-ionised-gas'
  | 'ionisation-front'
  | 'neutral-gas'
  | 'photosphere'
  | 'corona'
  | 'clouds'
  | 'ground';

export interface DetailFloor {
  readonly medium: DetailMedium;
  readonly floorM: Metres;
  readonly label: string;
}

export interface DetailReading {
  readonly medium: DetailMedium;
  readonly pixelM: Metres;
  readonly resolvedM: Metres;
  readonly floorM: Metres;
  readonly glassLimited: boolean;
  readonly belowFloor: boolean;
  readonly note?: string;
}

export type GlassFault = { readonly kind: 'invalid-glass'; readonly say: string };

// source: IAU definition, 648000 / pi arcseconds per radian
const ARCSEC_PER_RAD = 648000 / Math.PI;
// source: Johnson V / photopic reference wavelength in micrometres
export const DEFAULT_WAVELENGTH_UM = 0.55;
// source: Born & Wolf §8.5.2, first dark ring of circular Airy diffraction pattern 1.22 * lambda / D
const AIRY_FIRST_ZERO = 1.22;
// source: Nyquist sampling, two pixels per Rayleigh resolution element
export const NYQUIST_PIXELS = 2;

// source: docs/endless-zoom.md §3.9, optics as one continuous slider from naked eye to unlimited
export const GLASS_PRESETS: Readonly<Record<GlassPresetId, GlassPreset>> = {
  eye: { id: 'eye', label: 'Naked eye', apertureM: 0.007, seeingArcsec: 0, fillShare: 1, diffraction: true, noise: true, slider: 0.0 },
  amateur: { id: 'amateur', label: 'Amateur 20 cm', apertureM: 0.2, seeingArcsec: 1.5, fillShare: 0.9, diffraction: true, noise: true, slider: 0.16 },
  observatory: { id: 'observatory', label: '8 m observatory', apertureM: 8, seeingArcsec: 0.6, fillShare: 0.92, diffraction: true, noise: true, slider: 0.32 },
  giant: { id: 'giant', label: '39 m telescope', apertureM: 39, seeingArcsec: 0.4, fillShare: 0.92, diffraction: true, noise: true, slider: 0.48 },
  space: { id: 'space', label: 'Space telescope', apertureM: 2.4, seeingArcsec: 0, fillShare: 0.89, diffraction: true, noise: true, slider: 0.64 },
  array: { id: 'array', label: 'Optical array', apertureM: 150_000, seeingArcsec: 0, fillShare: 1e-4, diffraction: true, noise: true, slider: 0.8 },
  enough: { id: 'enough', label: 'Enough for the view', apertureM: null, seeingArcsec: 0, fillShare: 1, diffraction: true, noise: false, slider: 0.9 },
  unlimited: { id: 'unlimited', label: 'Unlimited', apertureM: Infinity, seeingArcsec: 0, fillShare: 1, diffraction: false, noise: false, slider: 1.0 },
};

const SLIDER_STOPS: readonly GlassPreset[] = [
  GLASS_PRESETS.eye,
  GLASS_PRESETS.amateur,
  GLASS_PRESETS.observatory,
  GLASS_PRESETS.giant,
  GLASS_PRESETS.space,
  GLASS_PRESETS.array,
];

// source: docs/endless-zoom.md §3.6, Spangler & Gwinn 1990 (warm ionised gas ~100 km), ionisation front ~100 au, photosphere ~100 km, coronal loops ~21 km, droplets 10 um, ground grains 1 mm
export const DETAIL_FLOORS: Readonly<Record<DetailMedium, DetailFloor>> = {
  'warm-ionised-gas': { medium: 'warm-ionised-gas', floorM: 1e5, label: 'Ion inertial length' },
  'ionisation-front': { medium: 'ionisation-front', floorM: 100 * astronomicalUnitM, label: 'Ionisation front mean free path' },
  'neutral-gas': { medium: 'neutral-gas', floorM: 100 * astronomicalUnitM, label: 'Ambipolar diffusion scale' },
  photosphere: { medium: 'photosphere', floorM: 1e5, label: 'Photospheric photon mean free path' },
  corona: { medium: 'corona', floorM: 2.1e4, label: 'Coronal loop threads' },
  clouds: { medium: 'clouds', floorM: 1e-5, label: 'Cloud droplets' },
  ground: { medium: 'ground', floorM: 1e-3, label: 'Surface grains' },
};

export function isGlassPresetId(name: string): name is GlassPresetId {
  return Object.hasOwn(GLASS_PRESETS, name);
}

export function rayleighRad(wavelengthUm: number, apertureM: Metres): Radians {
  if (!Number.isFinite(apertureM)) return 0;
  return (AIRY_FIRST_ZERO * wavelengthUm * 1e-6) / apertureM;
}

export function apertureForAngleM(angleRad: Radians, wavelengthUm: number = DEFAULT_WAVELENGTH_UM): Metres {
  return (AIRY_FIRST_ZERO * wavelengthUm * 1e-6) / angleRad;
}

export function apertureForPixelsM(
  focalPx: Pixels,
  wavelengthUm: number = DEFAULT_WAVELENGTH_UM,
  pixelsPerElement = NYQUIST_PIXELS,
): Metres {
  return apertureForAngleM(pixelsPerElement / focalPx, wavelengthUm);
}

function stopResolutionRad(stop: GlassPreset, wavelengthUm: number): Radians {
  const diff = stop.apertureM ? rayleighRad(wavelengthUm, stop.apertureM) : 0;
  const see = stop.seeingArcsec / ARCSEC_PER_RAD;
  return Math.hypot(diff, see);
}

export function glassFromSlider(slider: number, wavelengthUm: number = DEFAULT_WAVELENGTH_UM): GlassSetting {
  const clamped = Math.min(1, Math.max(0, slider));
  if (clamped >= GLASS_PRESETS.unlimited.slider - 1e-9) {
    return { preset: 'unlimited', wavelengthUm, slider: clamped };
  }
  if (clamped >= GLASS_PRESETS.enough.slider - 1e-9) {
    return { preset: 'enough', wavelengthUm, slider: clamped };
  }
  if (clamped <= SLIDER_STOPS[0]!.slider) {
    return { preset: 'eye', apertureM: GLASS_PRESETS.eye.apertureM!, seeingArcsec: 0, fillShare: 1, wavelengthUm, slider: 0 };
  }
  let idx = 0;
  while (idx + 1 < SLIDER_STOPS.length && clamped > SLIDER_STOPS[idx + 1]!.slider) idx++;
  const lo = SLIDER_STOPS[idx]!;
  const hi = SLIDER_STOPS[Math.min(idx + 1, SLIDER_STOPS.length - 1)]!;
  if (lo === hi) {
    const extra = (clamped - lo.slider) / Math.max(GLASS_PRESETS.enough.slider - lo.slider, 1e-9);
    const baselineM = lo.apertureM! * 10 ** (3 * extra);
    return { preset: 'array', apertureM: baselineM, seeingArcsec: 0, fillShare: lo.fillShare, wavelengthUm, slider: clamped };
  }
  const t = (clamped - lo.slider) / (hi.slider - lo.slider);
  const resLo = stopResolutionRad(lo, wavelengthUm);
  const resHi = stopResolutionRad(hi, wavelengthUm);
  const targetRes = Math.exp(Math.log(resLo) * (1 - t) + Math.log(resHi) * t);
  const seeingArcsec = lo.seeingArcsec * (1 - t) + hi.seeingArcsec * t;
  const seeingRad = seeingArcsec / ARCSEC_PER_RAD;
  const diffRad = targetRes > seeingRad ? Math.sqrt(targetRes * targetRes - seeingRad * seeingRad) : targetRes;
  const apertureM = Math.max(lo.apertureM!, Math.min(Math.max(lo.apertureM!, hi.apertureM!), apertureForAngleM(diffRad, wavelengthUm)));
  const fillShare = Math.exp(Math.log(lo.fillShare) * (1 - t) + Math.log(hi.fillShare) * t);
  return {
    preset: t < 0.5 ? lo.id : hi.id,
    apertureM,
    seeingArcsec,
    fillShare,
    wavelengthUm,
    slider: clamped,
  };
}

export function resolveGlassSetting(input: GlassSetting | undefined): Result<GlassSetting, GlassFault> {
  if (!input) return succeeded({ preset: 'unlimited', wavelengthUm: DEFAULT_WAVELENGTH_UM });
  if (!isGlassPresetId(input.preset)) {
    return failed({ kind: 'invalid-glass', say: `Unknown glass preset "${String(input.preset)}".` });
  }
  const wavelengthUm = input.wavelengthUm ?? DEFAULT_WAVELENGTH_UM;
  if (!(wavelengthUm > 0 && Number.isFinite(wavelengthUm))) {
    return failed({ kind: 'invalid-glass', say: 'Wavelength must be a positive finite number in micrometres.' });
  }
  if (input.apertureM !== undefined && !(input.apertureM > 0 && (Number.isFinite(input.apertureM) || input.preset === 'unlimited'))) {
    return failed({ kind: 'invalid-glass', say: 'Aperture diameter must be positive in metres.' });
  }
  if (input.seeingArcsec !== undefined && !(input.seeingArcsec >= 0 && Number.isFinite(input.seeingArcsec))) {
    return failed({ kind: 'invalid-glass', say: 'Seeing FWHM must be non-negative in arcseconds.' });
  }
  if (input.fillShare !== undefined && !(input.fillShare > 0 && input.fillShare <= 1 && Number.isFinite(input.fillShare))) {
    return failed({ kind: 'invalid-glass', say: 'Array fill share must lie in (0, 1].' });
  }
  return succeeded({ ...input, wavelengthUm });
}

export function glassResolution(
  focalPx: Pixels,
  setting?: GlassSetting,
): Result<GlassReading, GlassFault> {
  if (!(focalPx > 0 && Number.isFinite(focalPx))) {
    return failed({ kind: 'invalid-glass', say: 'Focal length in pixels must be positive and finite.' });
  }
  const checked = resolveGlassSetting(setting);
  if (!checked.ok) return checked;
  const resolved = checked.value;
  const preset = GLASS_PRESETS[resolved.preset];
  const wavelengthUm = resolved.wavelengthUm ?? DEFAULT_WAVELENGTH_UM;
  const pixelAngleRad = 1 / focalPx;
  const neededApertureM = apertureForPixelsM(focalPx, wavelengthUm, NYQUIST_PIXELS);
  const seeingArcsec = resolved.seeingArcsec ?? preset.seeingArcsec;
  const seeingRad = seeingArcsec / ARCSEC_PER_RAD;
  const fillShare = resolved.fillShare ?? preset.fillShare;

  if (preset.id === 'unlimited') {
    return succeeded({
      preset: preset.id,
      label: preset.label,
      apertureM: Infinity,
      neededApertureM,
      wavelengthUm,
      diffractionRad: 0,
      seeingRad: 0,
      resolutionRad: 0,
      resolutionPx: 0,
      pixelAngleRad,
      effectivePixelRad: pixelAngleRad,
      glassLimited: false,
      collectingAreaM2: Infinity,
      diffraction: false,
      noise: false,
    });
  }

  const apertureM = preset.id === 'enough'
    ? (resolved.apertureM ?? neededApertureM)
    : (resolved.apertureM ?? preset.apertureM ?? neededApertureM);
  const diffractionRad = rayleighRad(wavelengthUm, apertureM);
  const resolutionRad = Math.hypot(diffractionRad, seeingRad);
  const resolutionPx = resolutionRad * focalPx;
  const effectivePixelRad = Math.max(pixelAngleRad, resolutionRad / NYQUIST_PIXELS);
  const glassLimited = resolutionPx > NYQUIST_PIXELS * (1 + 1e-9);
  const collectingAreaM2 = (Math.PI / 4) * fillShare * apertureM * apertureM;

  return succeeded({
    preset: preset.id,
    label: preset.label,
    apertureM,
    neededApertureM,
    wavelengthUm,
    diffractionRad,
    seeingRad,
    resolutionRad,
    resolutionPx,
    pixelAngleRad,
    effectivePixelRad,
    glassLimited,
    collectingAreaM2,
    diffraction: preset.diffraction,
    noise: preset.noise,
  });
}

export function detailReading(
  distanceM: Metres,
  focalPx: Pixels,
  medium: DetailMedium,
  glass: GlassReading,
): DetailReading {
  const pixelM = pixelFootprint(distanceM, focalPx);
  const resolvedM = distanceM * glass.effectivePixelRad;
  const floorM = DETAIL_FLOORS[medium].floorM;
  const belowFloor = resolvedM < floorM;
  return {
    medium,
    pixelM,
    resolvedM,
    floorM,
    glassLimited: glass.glassLimited,
    belowFloor,
    ...(belowFloor && { note: 'nothing smaller here' }),
  };
}
