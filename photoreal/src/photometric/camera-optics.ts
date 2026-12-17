import { calibratedPupil } from './stpsf';
import {
  PSF_SPRITE_TILE_PX,
  PSF_SPRITE_ATLAS_W,
  PSF_SPRITE_ATLAS_H,
  PSF_INNER_HALF_SPAN_PX,
  PSF_OUTER_HALF_SPAN_PX,
  AUTO_EXPOSURE_HIST_BINS,
  AUTO_EXPOSURE_MIN_LOG2,
  AUTO_EXPOSURE_MAX_LOG2,
  PHYSICAL_CAMERA_PRESETS,
  SURVEY_PRESETS,
  EXPOSURE,
} from './generated/config';
export {
  PSF_SPRITE_TILE_PX,
  PSF_SPRITE_ATLAS_W,
  PSF_SPRITE_ATLAS_H,
  PSF_INNER_HALF_SPAN_PX,
  PSF_OUTER_HALF_SPAN_PX,
  AUTO_EXPOSURE_HIST_BINS,
  AUTO_EXPOSURE_MIN_LOG2,
  AUTO_EXPOSURE_MAX_LOG2,
  PHYSICAL_CAMERA_PRESETS,
} from './generated/config';
import { f32ToF16Bits, type DiffractionSpikeMode, type SurveyPresetId, type ViewSurveyModeId } from './types';

import type { PhysicalCameraPresetId } from './generated/config';
export type { PhysicalCameraPresetId } from './generated/config';

export type ApertureShape = 'circular' | 'hexagonal_18' | 'megaprime' | 'gaia_rectangular';
export type DetectorArchitecture = 'ideal' | 'ccd' | 'h2rg' | 'cmos_abg' | 'retina' | 'mcp' | 'si_as' | 'h4rg_10' | 'hgcdte' | 'insb' | 'bolometer';
/** Metering pattern shared by every camera, survey program and film body. */
export type ExposureMeteringMode = 'matrix' | 'centre' | 'spot' | 'highlight';
export const METERING_PATTERNS: readonly ExposureMeteringMode[] = ['matrix','centre','spot','highlight'];
export type TonemapOperatorId = 'lupton_asinh' | 'filmic_aces';

export interface SpiderVaneSpec {
  /** Vane orientation angle in pupil plane (deg, 0 = horizontal strut -> vertical spike at 90 deg). */
  angleDeg: number;
  /** Vane width as a fraction of primary aperture diameter D. */
  widthFrac: number;
  /** Optional tangential offset from pupil centre as a fraction of radius R = D/2 (e.g. Roman WFI struts). */
  offsetFrac?: number;
  /** The strut spans only the half chord on its positive axis (the JWST upper strut). */
  halfChord?: boolean;
}

/** Linear charge sharing with native neighbours, tabulated against wavelength (µm). */
export interface PixelResponseTable {
  um: readonly number[];
  side: readonly number[];
  vertical?: readonly number[];
  corner: readonly number[];
}

/** Shutter and readout timing. Unset fields keep the generic electronic shutter. */
export interface ExposureTiming {
  /** Sampling interval (s). Exposure times are whole multiples of it. */
  frameSec?: number;
  minSec?: number;
  /** Longest single integration (s). Defaults to the registered exposure. */
  maxSec?: number;
  /** Readout cost per integration (s). Defaults to one frame. */
  overheadSec?: number;
  /** A discrete menu of frame times, replacing the frame multiples. */
  allowedSec?: readonly number[];
  /** A multiple of the frame that the flight software does not offer, taken one frame shorter. */
  forbiddenSec?: number;
  /** Any time between the limits, as in a virtual or cinema camera. */
  programmable?: boolean;
  maxStack?: number;
}

/** A cinema or photographic lens body: f-number range and exposure index. */
export interface LensBody {
  fNumberRange: readonly [number, number];
  exposureIndex: number;
  exposureIndexRange: readonly [number, number];
}

export interface PhysicalCameraConfig {
  presetId: PhysicalCameraPresetId;
  instrument: string | null;
  group: string;
  spikeMode: DiffractionSpikeMode;
  label: string;
  apertureShape: ApertureShape;
  detectorType: DetectorArchitecture;
  /** Primary mirror / pupil diameter D in metres (collecting area ~ D^2, diffraction FWHM ~ lambda / D). */
  apertureDiameterM: number;
  /** Effective focal length f in metres (pixel scale = 0.206265 * pixelSizeUm / focalLengthM). */
  focalLengthM: number;
  /** Bare telescope focal length before the detector relay, when specified. */
  primaryFocalLengthM?: number;
  /** Detector pixel pitch in micrometres. */
  pixelSizeUm: number;
  /** Linear secondary mirror obstruction ratio epsilon = D_sec / D in [0, 0.85]. */
  centralObstructionRatio: number;
  /** Secondary support spider vanes / struts in the exit pupil. */
  rotatingSpider?: boolean;
  /** Published effective area at nominal aperture, including obscurations. */
  collectingAreaM2?: number;
  /** Centre and edge blocked area fractions at the given field radius. */
  vignetting?: { centre: number; edge: number; radiusDeg: number };
  /** Local MCP pulse-height bins and delivered FWHM in arcsec. */
  pulseResponse?: Readonly<Record<string, { first: number; widths: readonly number[]; control: 'pulseFuv' | 'pulseNuv' }>>;
  pulseFuv?: number;
  pulseNuv?: number;
  /** First-neighbour fractional pixel shifts per electron in x and y. */
  chargeShiftPerElectron?: readonly [number, number];
  spiderVanes: readonly SpiderVaneSpec[];
  /** Optional circular primary-mirror mounting pads (3 for HST OTA -> subtle Airy ring beading). */
  mirrorPadCount: number;
  /** Outer stop radius relative to the primary radius. */
  outerPupilRatio?: number;
  stpsf?: 'WFI' | 'NIRCam' | 'MIRI';
  /** Additional optics on the same survey output grid. */
  companionInstrument?: string;
  /** Optional STPSF field selection. Default is the channel or filter average. */
  wfiSca?: number;
  /** Hold the selected WFI filter stop fixed during a wavelength sweep. */
  wfiFilterUm?: number;
  wfiGrism?: 'GRISM0' | 'GRISM1';
  nircamModule?: 'A' | 'B';
  /** Nominal wavefront RMS in nm. Zero disables phase, including mapped OPDs. */
  wavefrontRmsNm: number;
  /** Atmospheric Moffat seeing FWHM in arcsec (0 for space telescopes). */
  seeingFwhmArcsec: number;
  /** Wide-angle mirror microroughness / optical scatter aureole energy fraction (Racine 1996 / Sandin 2014). */
  aureoleEnergyFrac: number;
  /** Characteristic core radius of the wide-angle scattering aureole in screen pixels. */
  aureoleCorePx: number;
  /** Single-frame integration time t_exp in seconds. */
  exposureTimeSec: number;
  /** Number of stacked exposures N_exp. */
  stackCount: number;
  /** Band-averaged quantum efficiency QE in [R, G, B]. */
  qeBands: [number, number, number];
  /** Detector conversion gain (e- / ADU). */
  gainEPerAdu: number;
  /** Full-well capacity per pixel per exposure (e-). */
  fullWellElectrons: number;
  /** RMS readout noise per exposure (e-). */
  readNoiseElectrons: number;
  /** Dark current rate (e- / px / s). */
  darkCurrentEPerSec: number;
  /** Sky background surface brightness in AB mag / arcsec^2 (V/r reference). */
  skyMagArcsec2: number;
  /** Fractional filter bandpass Delta_lambda / lambda (typically ~0.22 for broadband imaging). */
  filterFracBandwidth: number;
  /** Whether realistic Fourier-optics pupil PSF spikes/rings/glare are active (false in Mode A 'ideal_space' unless optics toggled). */
  enableRealisticOptics: boolean;
  /** Whether CCD full-well saturation clamping & vertical column bleeding are active. */
  enableSaturationBleed: boolean;
  /** A virtual camera at the observer: pupil and focal length follow the render grid. */
  virtualCamera?: boolean;
  /** Moffat index of the scattering aureole. Default 2.45. */
  aureoleBeta?: number;
  /** Measured outer extent of the aureole (arcsec). Default: its 1e-5 energy contour. */
  aureoleOuterArcsec?: number;
  /** Charge sharing on the native grid, folded into the effective PSF. */
  pixelResponse?: PixelResponseTable;
  timing?: ExposureTiming;
  /** Thermal emission of the warm optics as a grey body. */
  thermal?: { kelvin: number; emissivity: number };
  /** Manual exposures may change gain; the ADC then clips at adcMax counts. */
  selectableGain?: { adcMax: number };
  lens?: LensBody;
}

export interface AutoExposureConfig {
  enabled: boolean;
  /** Generated legacy name; the renderer reads ObsState.meteringMode. */
  meteringMode: string;
  /** Lower histogram percentile (in [0, 1]) used to anchor midtone exposure. */
  lowPercentile: number;
  /** Upper histogram percentile (in [0, 1]) used to protect bright cores from clipping. */
  highPercentile: number;
  /** Exponential eye-adaptation time constant tau_adapt in seconds (e.g. 0.85 s). */
  adaptationTimeSec: number;
  /** Target normalised post-gain mid-high luminance before Lupton/ACES tonemap. */
  targetKeyLuminance: number;
  /** Clamp bounds on auto-exposure gain multiplier relative to calibrated base gain. */
  minExposureMult: number;
  maxExposureMult: number;
  /** Manual exposure multiplier used when `enabled === false` (default 1.0). */
  manualExposureMult: number;
}

export function makeDefaultAutoExposureConfig(): AutoExposureConfig {
  return { ...EXPOSURE };
}

/** Return the authentic diffraction-spike / pupil mode for a given physical camera preset. */
export function defaultSpikeModeForCameraPreset(presetId: PhysicalCameraPresetId): DiffractionSpikeMode {
  return PHYSICAL_CAMERA_PRESETS[presetId].spikeMode;
}

/** Map survey / spike / Mode B state onto the corresponding physical camera preset (survey-driven when in auto_survey!). */
export function resolveCameraPresetForState(
  explicitPreset: PhysicalCameraPresetId | undefined,
  viewSurveyMode: ViewSurveyModeId | undefined,
  surveyPreset: SurveyPresetId,
  spikeMode: DiffractionSpikeMode | undefined,
  telescopeOptics: 'off' | 'hst' | 'jwst' | 'roman' | undefined,
): PhysicalCameraPresetId {
  if (viewSurveyMode && viewSurveyMode !== 'mode_a') {
    switch (viewSurveyMode) {
      case 'sdss':
        return 'sdss_2p5m';
      case 'decals':
        return 'decals_decam';
      case 'hst':
        return 'hst_acs';
      case 'jwst':
        return surveyPreset === 'jwst_miri' ? 'jwst_miri' : 'jwst_nircam';
      case 'euclid':
        return 'euclid_vis';
      case 'roman':
        return 'roman_wfi';
      case 'galex':
        return 'galex_uv';
    }
  }
  if (explicitPreset) {
    return explicitPreset;
  }
  if (telescopeOptics === 'off') {
    return 'ideal_space';
  }
  if (telescopeOptics === 'jwst') {
    return surveyPreset === 'jwst_miri' ? 'jwst_miri' : 'jwst_nircam';
  }
  if (telescopeOptics === 'roman') {
    return 'roman_wfi';
  }
  if (telescopeOptics === 'hst') {
    return 'hst_acs';
  }
  if (surveyPreset !== 'custom_bands' && surveyPreset !== 'custom_lambda') {
    const survey = SURVEY_PRESETS[surveyPreset];
    // Older permalinks can omit the survey. Fall through to the legacy defaults.
    if (survey && (!spikeMode || spikeMode === survey.defaultSpikeMode)) return survey.camera;
  }
  if (spikeMode === 'clean') return 'ideal_space';
  if (spikeMode === 'jwst_6plus2') {
    return 'jwst_nircam';
  }
  if (spikeMode === 'roman_6vane') {
    return 'roman_wfi';
  }
  if (spikeMode === 'euclid_6vane') {
    return 'euclid_vis';
  }
  if (spikeMode === 'ground_moffat') {
    return surveyPreset === 'galex_uv' ? 'galex_uv' : surveyPreset === 'sdss_opt' ? 'sdss_2p5m' : 'decals_decam';
  }
  return 'hst_acs';
}

/** Positive detector rotation moves the fixed telescope spider clockwise
 * in detector coordinates. Resolve before caching both PSF and ghost. */
export function atRotator(cam: PhysicalCameraConfig, degrees = 0): PhysicalCameraConfig {
  if (!cam.rotatingSpider || !Number.isFinite(degrees) || degrees % 360 === 0) return cam;
  return { ...cam, spiderVanes: cam.spiderVanes.map(v => ({ ...v, angleDeg: v.angleDeg - degrees % 360 })) };
}

/** Howland (2002), PMID 12358315. Input diameter in metres, fit radius in mm. */
export function ocularRmsNm(diameterM: number): number {
  return 1000 * 10 ** -1.918 * (diameterM * 500) ** 3.023;
}

/** Compute plate scale in arcsec/pixel from focal length f (m) and pixel pitch (um). */
export function computeCameraPixelScaleArcsec(cam: Pick<PhysicalCameraConfig, 'focalLengthM' | 'pixelSizeUm'>): number {
  return (206.264806247 * Math.max(cam.pixelSizeUm, 0.2)) / Math.max(cam.focalLengthM * 1000.0, 1e-3);
}

/** Compute focal ratio N = f / D. */
export function computeCameraFRatio(cam: Pick<PhysicalCameraConfig, 'apertureDiameterM' | 'focalLengthM'>): number {
  return Math.max(cam.focalLengthM, 1e-4) / Math.max(cam.apertureDiameterM, 1e-4);
}

/**
 * Compute physical effective light-collecting area A_eff (m^2), strictly proportional to D^2
 * for a fixed dimensionless pupil geometry (doubling D increases A_eff by 4.000x).
 */
export function computeEffectiveCollectingAreaM2(
  cam: Pick<
    PhysicalCameraConfig,
    'apertureShape' | 'apertureDiameterM' | 'centralObstructionRatio' | 'spiderVanes' | 'mirrorPadCount' | 'outerPupilRatio' | 'collectingAreaM2' | 'presetId'
  >,
): number {
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  const r = 0.5 * d;
  const eps = Math.min(Math.max(cam.centralObstructionRatio, 0.0), 0.92);
  if (cam.collectingAreaM2) return cam.collectingAreaM2 * (d / PHYSICAL_CAMERA_PRESETS[cam.presetId].apertureDiameterM) ** 2;
  // JDox area already excludes the projected struts (see instrument README).
  if (cam.apertureShape === 'hexagonal_18') return 25.4 * (d / 6.5) ** 2;
  // Gaia mission §3.3.1, area for a single line of sight.
  if (cam.apertureShape === 'gaia_rectangular') return d ** 2 * (.5 / 1.45);
  // CFHT MegaPrime §2.3 gives the net area including the four branches.
  if (cam.apertureShape === 'megaprime') return 8.0216 * (d / 3.58) ** 2;
  const outer = cam.outerPupilRatio ?? 1;
  const fillShape = outer ** 2 - eps ** 2;
  let vaneAreaFrac = 0;
  for (const v of cam.spiderVanes) {
    const b2 = (v.offsetFrac ?? 0) ** 2;
    const length = Math.sqrt(Math.max(0, outer ** 2 - b2)) - Math.sqrt(Math.max(0, eps ** 2 - b2));
    // Length in R, width in D. Ignore overlaps at pad/strut intersections.
    vaneAreaFrac += (v.halfChord ? 2 : 4) * length * v.widthFrac / Math.PI;
  }
  const padFrac = cam.mirrorPadCount * HST_PAD_RADIUS ** 2;
  const netFill = Math.max(fillShape - vaneAreaFrac - padFrac, 0.05);
  return Math.PI * r * r * netFill;
}

/** Smooth anti-aliased signed-distance coverage in [0, 1] over 1 pupil sample width. */
function aaStep(signedDist: number, aaWidth: number): number {
  const t = 0.5 - signedDist / Math.max(aaWidth, 1e-6);
  if (t <= 0.0) return 0.0;
  if (t >= 1.0) return 1.0;
  return t * t * (3.0 - 2.0 * t);
}

/** Signed distance to a regular flat-topped hexagon of apothem (inradius) `a`. */
function sdHexagon(x: number, y: number, a: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  return Math.max(ay, 0.86602540378 * ax + 0.5 * ay) - a;
}

// Biretta ISR 2014-10, OTA (V3,V2) in R. Rotate with the display spider.
const HST_PAD_RADIUS = .065;
const HST_PADS = [[.8921, 0], [-.4615, .7555], [-.4564, -.7606]].map(
  ([x, y]) => [(x! - y!) * Math.SQRT1_2, (x! + y!) * Math.SQRT1_2] as const,
);

// McElwain et al. (2023), projected onto the nominal 6.5 m pupil scale.
const JWST_FLAT_M = 1.32;
const JWST_GAP_M = .007;
const JWST_18_HEX_CENTRES: ReadonlyArray<[number, number]> = (() => {
  const out: [number, number][] = [];
  // Pitch p between adjacent hexagon centres normalized to circumscribed radius R = 1.0
  const pitch = (JWST_FLAT_M + JWST_GAP_M) / 3.25;
  const e1x = pitch;
  const e1y = 0.0;
  const e2x = 0.5 * pitch;
  const e2y = 0.86602540378 * pitch;
  for (let q = -2; q <= 2; q++) {
    for (let s = -2; s <= 2; s++) {
      const ring = Math.max(Math.abs(q), Math.abs(s), Math.abs(q + s));
      if (ring === 0 || ring > 2) continue;
      const cx = q * e1x + s * e2x;
      const cy = q * e1y + s * e2y;
      out.push([cy, cx]);
    }
  }
  return out;
})();

/**
 * Evaluate complex exit-pupil amplitude A(u_x, u_y) and optical path difference OPD(u_x, u_y) (in um)
 * at physical pupil coordinates (u_x, u_y) in metres.
 */
export function evaluatePupilSample(
  cam: Pick<
    PhysicalCameraConfig,
    | 'apertureShape'
    | 'apertureDiameterM'
    | 'centralObstructionRatio'
    | 'spiderVanes'
    | 'mirrorPadCount' | 'outerPupilRatio'
    | 'wavefrontRmsNm'
  > & Partial<Pick<PhysicalCameraConfig, 'detectorType'>>,
  uxM: number,
  uyM: number,
  duM: number,
): { amp: number; opdUm: number } {
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  const rMax = 0.5 * d;
  const nx = uxM / rMax;
  const ny = uyM / rMax;
  const rNorm = Math.hypot(nx, ny);
  const aaNorm = Math.max(duM / rMax, 1e-4);

  if (rNorm > 1.08 + aaNorm) {
    return { amp: 0.0, opdUm: 0.0 };
  }

  let amp = 0.0;
  if (cam.apertureShape === 'gaia_rectangular') {
    amp = aaStep(Math.abs(nx) - 1, aaNorm) * aaStep(Math.abs(ny) - .5 / 1.45, aaNorm);
  } else if (cam.apertureShape === 'hexagonal_18') {
    const segApothem = JWST_FLAT_M / 6.5;
    let bestSd = 1e9;
    for (let i = 0; i < JWST_18_HEX_CENTRES.length; i++) {
      const c = JWST_18_HEX_CENTRES[i]!;
      // Segment centres run along y. Face normals must follow that lattice
      // or the corners overlap adjacent mirrors and leave triangular holes.
      const sd = sdHexagon(nx - c[0], ny - c[1], segApothem);
      if (sd < bestSd) bestSd = sd;
    }
    amp = aaStep(bestSd, aaNorm);
  } else {
    const outerCov = aaStep(rNorm - (cam.outerPupilRatio ?? 1), aaNorm);
    const eps = Math.min(Math.max(cam.centralObstructionRatio, 0.0), 0.92);
    let distance = rNorm;
    if (cam.apertureShape === 'megaprime') {
      // A 30 cm bridge along the short spider branch joins two 67.5 cm caps.
      const along = (nx + ny) * Math.SQRT1_2;
      const nearest = Math.max(0, Math.min(.30 / 1.79, along));
      distance = Math.hypot(along - nearest, (nx - ny) * Math.SQRT1_2);
    }
    const innerPass = eps > 1e-4 ? aaStep(eps - distance, aaNorm) : 1.0;
    amp = outerCov * innerPass;
  }

  if (amp <= 1e-5) {
    return { amp: 0.0, opdUm: 0.0 };
  }

  // Foveal Stiles-Crawford effect (PMID 8350150). Centre the peak and
  // average horizontal and vertical intensity slopes, .047 and .053/mm².
  // The Fourier pupil takes the square root of directional efficiency.
  if (cam.detectorType === 'retina')
    amp *= 10 ** (-.5 * .05 * (rNorm * rMax * 1000) ** 2);

  // Secondary mirror support spider vanes / struts
  for (let i = 0; i < cam.spiderVanes.length; i++) {
    const v = cam.spiderVanes[i]!;
    const th = (v.angleDeg * Math.PI) / 180.0;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    const off = v.offsetFrac ?? 0.0;
    const along = nx * ct + ny * st;
    const perp = -nx * st + ny * ct - off;
    const halfW = v.widthFrac;
    // Offset/tripod struts (JWST upper strut or Roman V-struts) can be single-sided or full-chord.
    if (v.halfChord && along < -0.05) {
      continue;
    }
    const overlap = Math.max(
      0.0,
      Math.min(perp + 0.5 * aaNorm, halfW) - Math.max(perp - 0.5 * aaNorm, -halfW),
    );
    // A binary vane blocks a fraction of the coherent field in this
    // subcell. Taking sqrt(open fraction) underestimates the shadow of
    // a thin support, particularly when centred between subcells.
    const vanePass = Math.max(0, 1 - overlap / aaNorm);
    amp *= vanePass;
    if (amp <= 1e-5) {
      return { amp: 0.0, opdUm: 0.0 };
    }
  }

  for (let k = 0; k < cam.mirrorPadCount && k < HST_PADS.length; k++) {
    const [px, py] = HST_PADS[k]!;
    amp *= aaStep(HST_PAD_RADIUS - Math.hypot(nx - px, ny - py), aaNorm);
  }

  // Low-order Zernike wavefront OPD (defocus Z4 + primary spherical Z11 + trefoil Z9)
  let opdUm = 0.0;
  if (cam.wavefrontRmsNm > 0.1) {
    const rmsUm = cam.wavefrontRmsNm * 1e-3;
    const r2 = Math.min(rNorm * rNorm, 1.0);
    if (cam.detectorType === 'retina') {
      // Thibos et al. (PMID 12358314): asymmetric modes average near
      // zero. Salmon & van de Pol (17137985): |C40| = 0.13 um at 6 mm.
      // A positive representative coefficient, extrapolated at fixed
      // primary spherical aberration. Paraxial focus removes piston and
      // the quadratic term of Z40, leaving 6 sqrt(5) rho^4 (Xu, 31044967).
      const c40 = Math.min(rmsUm, .13 * (d / .006) ** 4);
      return { amp, opdUm: 6 * Math.sqrt(5) * c40 * r2 * r2 };
    }
    const phi = Math.atan2(ny, nx);
    const zDefocus = Math.sqrt(3.0) * (2.0 * r2 - 1.0);
    const zSpherical = Math.sqrt(5.0) * (6.0 * r2 * r2 - 6.0 * r2 + 1.0);
    const zTrefoil = Math.sqrt(8.0) * rNorm * r2 * Math.cos(3.0 * phi);
    opdUm = rmsUm * (0.55 * zDefocus + 0.58 * zSpherical + 0.35 * zTrefoil);
  }

  return { amp, opdUm };
}

/** In-place 1D radix-2 Cooley-Tukey complex FFT (`re`, `im` strided). */
function fft1dStrided(
  re: Float64Array,
  im: Float64Array,
  offset: number,
  stride: number,
  n: number,
  inverse: boolean,
): void {
  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const ai = offset + i * stride;
      const aj = offset + j * stride;
      const tr = re[ai]!;
      const ti = im[ai]!;
      re[ai] = re[aj]!;
      im[ai] = im[aj]!;
      re[aj] = tr;
      im[aj] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  const sign = inverse ? 1.0 : -1.0;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2.0 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let start = 0; start < n; start += len) {
      let wRe = 1.0;
      let wIm = 0.0;
      for (let k = 0; k < half; k++) {
        const uIdx = offset + (start + k) * stride;
        const vIdx = offset + (start + k + half) * stride;
        const vr = re[vIdx]! * wRe - im[vIdx]! * wIm;
        const vi = re[vIdx]! * wIm + im[vIdx]! * wRe;
        const ur = re[uIdx]!;
        const ui = im[uIdx]!;
        re[uIdx] = ur + vr;
        im[uIdx] = ui + vi;
        re[vIdx] = ur - vr;
        im[vIdx] = ui - vi;
        const nwRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nwRe;
      }
    }
  }

  if (inverse) {
    const invN = 1.0 / n;
    for (let i = 0; i < n; i++) {
      const idx = offset + i * stride;
      re[idx] = re[idx]! * invN;
      im[idx] = im[idx]! * invN;
    }
  }
}

/** In-place 2D radix-2 complex FFT on row-major `n x n` Float64Arrays (`n` must be a power of 2). */
export function fft2dInPlace(re: Float64Array, im: Float64Array, n: number, inverse = false): void {
  for (let y = 0; y < n; y++) {
    fft1dStrided(re, im, y * n, 1, n, inverse);
  }
  // Large seeing transforms thrash the cache on each strided butterfly.
  // Gather one cache line per row, retaining exactly the same FFT order.
  const block = Math.min(n, 8);
  const a = new Float64Array(n * block), b = new Float64Array(n * block);
  for (let x = 0; x < n; x += block) {
    for (let y = 0; y < n; y++)
      for (let j = 0; j < block; j++) {
        a[j*n+y] = re[y*n+x+j]!;
        b[j*n+y] = im[y*n+x+j]!;
      }
    for (let j = 0; j < block; j++)
      fft1dStrided(a, b, j*n, 1, n, inverse);
    for (let y = 0; y < n; y++)
      for (let j = 0; j < block; j++) {
        re[y*n+x+j] = a[j*n+y]!;
        im[y*n+x+j] = b[j*n+y]!;
      }
  }
}

// A real PSF needs only the non-negative horizontal frequencies. Keep the
// reference butterfly order but gather each column once, avoiding an entire
// strided FFT through a multi-megabyte plane for each survey partition.
export function realTransfer(re: Float64Array, n: number): Float32Array<ArrayBuffer> {
  const im = new Float64Array(n * n);
  for (let y = 0; y < n; y++) {
    const start = y * n;
    for (let x = start; x < start + n; x++) {
      if (re[x] !== 0) {
        fft1dStrided(re, im, start, 1, n, false);
        break;
      }
    }
  }
  const otf = new Float32Array((n / 2 + 1) * n * 2);
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let x = 0; x <= n / 2; x++) {
    for (let y = 0; y < n; y++) {
      a[y] = re[y * n + x]!;
      b[y] = im[y * n + x]!;
    }
    fft1dStrided(a, b, 0, 1, n, false);
    for (let y = 0; y < n; y++) {
      const i = 2 * (x * n + y);
      otf[i] = a[y]!;
      otf[i + 1] = b[y]!;
    }
  }
  return otf;
}

/** Convert the nominal mode mixture to the specified piston-removed RMS.
 * Zernikes are not orthogonal over an obscured or segmented pupil. Sample
 * the actual transmission on a wavelength-independent quadrature grid.
 */
export function pupilPhaseScale(cam: PhysicalCameraConfig): number {
  // The population RMS over all modes is not the RMS of the mean
  // wavefront. The retinal coefficient is already in physical units.
  if (cam.detectorType === 'retina' || cam.wavefrontRmsNm <= .1) return 1;
  const n = 256;
  const step = 1.1 * cam.apertureDiameterM / n;
  let weight = 0, sum = 0, second = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const { amp, opdUm } = evaluatePupilSample(cam,
        (x + .5 - n / 2) * step, (y + .5 - n / 2) * step, step);
      const w = amp * amp;
      weight += w;
      sum += w * opdUm;
      second += w * opdUm ** 2;
    }
  }
  const variance = second / weight - (sum / weight) ** 2;
  return variance > 0 ? cam.wavefrontRmsNm * .001 / Math.sqrt(variance) : 1;
}

export interface MonochromaticFourierPsfResult {
  gridSize: number;
  angularStepArcsec: number;
  collectingAreaM2: number;
  fwhmArcsec: number;
  /** Flux-normalised (`sum === 1.0`) 2D PSF centered at `(gridSize/2, gridSize/2)`. */
  psf: Float32Array;
}

/**
 * Exact Fraunhofer Fourier-optics monochromatic PSF:
 *   PSF(theta; lambda) = |FFT(pupil(u; lambda))|^2
 * evaluated directly on the target angular grid `angularStepArcsec` via the exact Fourier reciprocity
 * pupil spacing `du = lambda / (N * dtheta_rad)`.
 */
export function computeMonochromaticFourierPsf(
  cam: PhysicalCameraConfig,
  wavelengthUm: number,
  gridSize = 256,
  angularStepArcsec?: number,
  pupilSamples = 1,
): MonochromaticFourierPsfResult {
  if ((gridSize & (gridSize - 1)) !== 0 || gridSize < 32) {
    throw new Error(`gridSize must be a power of 2 >= 32, got ${gridSize}`);
  }
  const lamM = Math.max(wavelengthUm, 0.08) * 1e-6;
  const d = Math.max(cam.apertureDiameterM, 1e-5);
  // Default angular step gives ~4.5 px across Airy FWHM = 1.028 * lambda / D (well-sampled & zero wrap)
  const airyArcsec = (1.028 * (lamM / d) * 206264.806247);
  const dThetaArcsec = angularStepArcsec ?? airyArcsec / 4.5;
  const dThetaRad = Math.max(dThetaArcsec, 1e-6) / 206264.806247;
  const duM = lamM / (gridSize * dThetaRad);

  const n2 = gridSize * gridSize;
  const re = new Float64Array(n2);
  const im = new Float64Array(n2);
  const half = gridSize >> 1;
  let areaGridM2 = 0.0;
  const calibrated = calibratedPupil(cam, wavelengthUm);
  const phasePerUm = (2.0 * Math.PI * (calibrated?.scale ?? pupilPhaseScale(cam))) / Math.max(wavelengthUm, 0.08);

  for (let y = 0; y < gridSize; y++) {
    const uyM = (y - half) * duM;
    const row = y * gridSize;
    for (let x = 0; x < gridSize; x++) {
      const uxM = (x - half) * duM;
      // Average complex amplitude before squaring. A single coverage sample
      // aliases curved edges and diagonal vanes into false radial structure.
      if (Math.hypot(uxM, uyM) > 0.55 * d + 2 * duM) continue;
      const pitch = duM / pupilSamples;
      const index = row + x;
      const sign = ((x + y) & 1) === 0 ? 1 : -1;
      for (let j = 0; j < pupilSamples; j++)
        for (let i = 0; i < pupilSamples; i++) {
          const u = uxM + (i + 0.5 - pupilSamples / 2) * pitch;
          const v = uyM + (j + 0.5 - pupilSamples / 2) * pitch;
          const s = calibrated ? calibrated.sample(u, v) : evaluatePupilSample(cam, u, v, pitch);
          if (s.amp <= 0) continue;
          areaGridM2 += s.amp * s.amp * pitch * pitch;
          const phase = phasePerUm * s.opdUm;
          const amplitude = (sign * s.amp) / (pupilSamples * pupilSamples);
          re[index]! += amplitude * Math.cos(phase);
          im[index]! += amplitude * Math.sin(phase);
        }
    }
  }

  fft2dInPlace(re, im, gridSize, false);

  // Optional ground-based atmospheric Kolmogorov/Moffat seeing convolution via OTF product
  if (cam.seeingFwhmArcsec > 1e-4) {
    for (let i = 0; i < n2; i++) {
      const p = re[i]! * re[i]! + im[i]! * im[i]!;
      re[i] = p;
      im[i] = 0.0;
    }
    fft2dInPlace(re, im, gridSize, false);
    const fwhmPx = cam.seeingFwhmArcsec / dThetaArcsec;
    const sigmaFreq = gridSize / (Math.PI * Math.max(fwhmPx, 0.25));
    for (let fy = 0; fy < gridSize; fy++) {
      const ky = fy <= half ? fy : fy - gridSize;
      const row = fy * gridSize;
      for (let fx = 0; fx < gridSize; fx++) {
        const kx = fx <= half ? fx : fx - gridSize;
        const kr = Math.hypot(kx, ky);
        // Kolmogorov long-exposure atmospheric OTF: exp(-3.44 * (lambda * f / r_0)^(5/3))
        const otf = Math.exp(-0.5 * Math.pow(kr / Math.max(sigmaFreq, 1e-4), 1.6666667));
        re[row + fx] = re[row + fx]! * otf;
        im[row + fx] = im[row + fx]! * otf;
      }
    }
    fft2dInPlace(re, im, gridSize, true);
    const psf = new Float32Array(n2);
    let sum = 0.0;
    for (let i = 0; i < n2; i++) {
      const val = Math.max(re[i]!, 0.0);
      psf[i] = val;
      sum += val;
    }
    const invSum = sum > 0 ? 1.0 / sum : 1.0;
    for (let i = 0; i < n2; i++) psf[i] = psf[i]! * invSum;
    return {
      gridSize,
      angularStepArcsec: dThetaArcsec,
      collectingAreaM2: areaGridM2 > 0 ? areaGridM2 : computeEffectiveCollectingAreaM2(cam),
      fwhmArcsec: measurePsfFwhmArcsec(psf, gridSize, dThetaArcsec),
      psf,
    };
  }

  const psf = new Float32Array(n2);
  let totalPower = 0.0;
  for (let i = 0; i < n2; i++) {
    const p = re[i]! * re[i]! + im[i]! * im[i]!;
    psf[i] = p;
    totalPower += p;
  }
  const invTot = totalPower > 0 ? 1.0 / totalPower : 1.0;
  for (let i = 0; i < n2; i++) {
    psf[i] = psf[i]! * invTot;
  }

  return {
    gridSize,
    angularStepArcsec: dThetaArcsec,
    collectingAreaM2: areaGridM2 > 0 ? areaGridM2 : computeEffectiveCollectingAreaM2(cam),
    fwhmArcsec: measurePsfFwhmArcsec(psf, gridSize, dThetaArcsec),
    psf,
  };
}

/** Sub-pixel azimuthally averaged radial half-maximum diameter (FWHM) in arcseconds (bilinear 1/8-px radial walk). */
export function measurePsfFwhmArcsec(psf: Float32Array, gridSize: number, angularStepArcsec: number): number {
  const c = gridSize >> 1;
  const peak = psf[c * gridSize + c] ?? 0;
  if (peak <= 0) return 0;
  const halfMax = 0.5 * peak;
  const maxR = Math.min(c - 2, 64);
  const stepR = 0.125;
  const nAngles = 32;

  let prevVal = peak;
  let prevR = 0.0;
  for (let r = stepR; r <= maxR; r += stepR) {
    let sum = 0.0;
    for (let a = 0; a < nAngles; a++) {
      const th = (2.0 * Math.PI * a) / nAngles;
      sum += sampleCenteredPsfBilinear(psf, gridSize, r * Math.cos(th), r * Math.sin(th));
    }
    const v = sum / nAngles;
    if (v <= halfMax) {
      const t = (prevVal - halfMax) / Math.max(prevVal - v, 1e-12);
      const rHalfPx = prevR + Math.min(Math.max(t, 0.0), 1.0) * stepR;
      return 2.0 * rHalfPx * angularStepArcsec;
    }
    prevVal = v;
    prevR = r;
  }
  return 2.0 * maxR * angularStepArcsec;
}

/** Bilinear lookup into a centered `N x N` float32 PSF grid at offset `(dx, dy)` from `(N/2, N/2)`. */
function sampleCenteredPsfBilinear(psf: Float32Array, n: number, dx: number, dy: number): number {
  const c = n >> 1;
  const fx = c + dx;
  const fy = c + dy;
  if (fx < 0.0 || fy < 0.0 || fx >= n - 1.001 || fy >= n - 1.001) {
    return 0.0;
  }
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const r0 = iy * n + ix;
  const r1 = r0 + n;
  const v0 = (psf[r0] ?? 0) * (1.0 - tx) + (psf[r0 + 1] ?? 0) * tx;
  const v1 = (psf[r1] ?? 0) * (1.0 - tx) + (psf[r1 + 1] ?? 0) * tx;
  return v0 * (1.0 - ty) + v1 * ty;
}

// The core is only three samples across in the telescope transfer. Linear
// rescaling of the sub-bands diffuses that core into the first dark ring.
// Use separable Catmull-Rom there and keep the cheaper sampler in the wings.
function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*(b-c)+d-a)));
}

function cubicRow(p: Float32Array, k: number, t: number) {
  return cubic(p[k-1]!, p[k]!, p[k+1]!, p[k+2]!, t);
}

function sampleCore(p: Float32Array, n: number, x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y);
  const k = (j + n/2)*n + i + n/2;
  const t = x-i;
  return Math.max(0, cubic(cubicRow(p, k-n, t), cubicRow(p, k, t),
    cubicRow(p, k+n, t), cubicRow(p, k+2*n, t), y-j));
}

export interface PsfBandSample {
  wavelengthUm: number;
  weight: number;
}

export type PsfChannelMix = [PsfBandSample[], PsfBandSample[], PsfBandSample[]];

/** Inverse wavelength ratios and photon weights for both the FFT and its outer wings. */
export function psfQuadrature(cam: PhysicalCameraConfig, bandCenterWavelengthUm: number,
  numSubLambdas: number, bandMix: readonly PsfBandSample[], photonQuantiles?: readonly number[]) {
  if (numSubLambdas <= 1 && !bandMix.length) return { scales: [1], weights: [1] };
  const bw = Math.min(Math.max(cam.filterFracBandwidth, 0.02), 0.45);
  const weights: number[] = [];
  const scales: number[] = [];
  const bands = bandMix.length > 0 ? bandMix : [{ wavelengthUm: bandCenterWavelengthUm, weight: 1 }];
  const totalBandWeight = bands.reduce((sum, band) => sum + band.weight, 0);
  if (photonQuantiles?.length) {
    for (const lambda of photonQuantiles) {
      scales.push(bandCenterWavelengthUm / lambda);
      weights.push(1 / photonQuantiles.length);
    }
  } else for (const band of bands) {
    const first = weights.length;
    const samples = Math.max(3, Math.round((numSubLambdas * band.weight) / totalBandWeight));
    let sampleWeight = 0.0;
    for (let m = 0; m < samples; m++) {
      const u = (m / (samples - 1)) * 2.0 - 1.0;
      // Use a super-Gaussian passband around each contributing filter.
      const weight = Math.exp(-0.5 * Math.pow(u * 1.45, 4.0));
      const wavelength = band.wavelengthUm * (1.0 + 0.5 * bw * u);
      weights.push(weight);
      scales.push(bandCenterWavelengthUm / wavelength);
      sampleWeight += weight;
    }
    for (let m = first; m < weights.length; m++) {
      weights[m] = (weights[m]! * band.weight) / (sampleWeight * totalBandWeight);
    }
  }

  return { scales, weights };
}

/**
 * Synthesise a polychromatic broadband PSF on `n x n` by integrating `numSubLambdas` wavelengths
 * across the filter transmission profile `[lambda * (1 - bw/2), lambda * (1 + bw/2)]`, capturing
 * authentic radial rainbow dispersion along diffraction spikes and Airy rings!
 */
export function computePolychromaticBandPsf(
  cam: PhysicalCameraConfig,
  bandCenterWavelengthUm: number,
  gridSize: number,
  angularStepArcsec: number,
  numSubLambdas = 7,
  bandMix: readonly PsfBandSample[] = [],
  pupilSamples = 1,
  photonQuantiles?: readonly number[],
): Float32Array {
  const base = computeMonochromaticFourierPsf(
    cam,
    bandCenterWavelengthUm,
    gridSize,
    angularStepArcsec,
    pupilSamples,
  );
  if (numSubLambdas <= 1 && bandMix.length === 0) {
    return base.psf;
  }

  const n = gridSize;
  const c = n >> 1;
  const out = new Float32Array(n * n);
  const { scales, weights } = psfQuadrature(cam, bandCenterWavelengthUm, numSubLambdas, bandMix, photonQuantiles);

  const core = cam.stpsf ? Math.min(48, (c - 3) / Math.max(...scales)) : 0;
  let outSum = 0.0;
  for (let y = 0; y < n; y++) {
    const dy = y - c;
    const row = y * n;
    for (let x = 0; x < n; x++) {
      const dx = x - c;
      const inside = dx*dx + dy*dy < core*core;
      let acc = 0.0;
      for (let m = 0; m < scales.length; m++) {
        const s = scales[m]!;
        // 2D Jacobian s^2 preserves flux at every sub-wavelength!
        acc += weights[m]! * (s * s) * (inside ? sampleCore(base.psf, n, dx * s, dy * s)
          : sampleCenteredPsfBilinear(base.psf, n, dx * s, dy * s));
      }
      out[row + x] = acc;
      outSum += acc;
    }
  }
  const invSum = outSum > 0 ? 1.0 / outSum : 1.0;
  for (let i = 0; i < out.length; i++) {
    out[i] = out[i]! * invSum;
  }
  return out;
}

function samplePsfPixel(
  psf: Float32Array,
  n: number,
  x: number,
  y: number,
  apertureOffset: number,
): number {
  // Product two-point Gauss–Legendre quadrature over a unit square pixel.
  return 0.25 * (
    sampleCenteredPsfBilinear(psf, n, x - apertureOffset, y - apertureOffset) +
    sampleCenteredPsfBilinear(psf, n, x + apertureOffset, y - apertureOffset) +
    sampleCenteredPsfBilinear(psf, n, x - apertureOffset, y + apertureOffset) +
    sampleCenteredPsfBilinear(psf, n, x + apertureOffset, y + apertureOffset)
  );
}

/** Detector-derived atlas scale for seeing-dominated optics. Other atlases use Airy sampling. */
export function resolvePsfSpriteDetectorScaleArcsec(cam: PhysicalCameraConfig): number | undefined {
  return cam.seeingFwhmArcsec > 0.05
    ? Math.max(computeCameraPixelScaleArcsec(cam), cam.seeingFwhmArcsec * 0.36)
    : undefined;
}

/**
 * Build the `512 x 256` `rgba16float` (IEEE-754 half-float Uint16Array) Dual-Scale Polychromatic
 * Fourier-Optics PSF Sprite Atlas uploaded to WebGPU (`t_psf_sprite`) whenever camera/band changes:
 *   - Left `256x256` (`[0..255, 0..255]`): Inner high-res Fourier PSF (`+-32` screen px, `0.25 px/texel`)
 *   - Right `256x256` (`[256..511, 0..255]`): Outer wide-field Fourier spikes + Racine/Sandin glare wing (`+-192` screen px, `1.50 px/texel`)
 * Both tiles store screen-pixel surface-brightness `I_psf(dx_px, dy_px)` normalized so a unit-luminosity
 * star (`lum = 1`) produces consistent peak & spike brightness across all presets and bands!
 */
export function buildDualScaleFourierPsfSpriteRgba16(
  cam: PhysicalCameraConfig,
  bandWavelengthsUm: [number, number, number],
  channelMix?: PsfChannelMix,
): Uint16Array<ArrayBuffer> {
  const n = PSF_SPRITE_TILE_PX; // 256
  const nOuterFft = 1024; // 1024x1024 outer Fraunhofer FFT -> >5.5 samples across spider vanes & +-210 screen-px unclipped reach!
  const c = n >> 1;
  const refLamUm = Math.min(Math.max(bandWavelengthsUm[1] ?? 0.62, 0.14), 24.0);
  const dBase = Math.max(PHYSICAL_CAMERA_PRESETS[cam.presetId]?.apertureDiameterM ?? cam.apertureDiameterM, 0.005);
  const dEff = Math.max(cam.apertureDiameterM, 0.005);
  // Screen-pixel plate scale anchored to critical space-telescope focal-plane sampling (~1.15 px Airy FWHM at D = dBase,
  // ~1.65 px for mid-IR JWST MIRI 7.7-21 um diffraction!), so doubling `cam.apertureDiameterM` sharpens FWHM by 2x!
  const airyBaseArcsec = (1.028 * ((refLamUm * 1e-6) / dBase) * 206264.806247);
  const airySamplePx = refLamUm > 4.5 ? 1.65 : 1.15;
  const screenPxArcsec = resolvePsfSpriteDetectorScaleArcsec(cam) ?? airyBaseArcsec / airySamplePx;

  // Relative chromatic wavelengths normalized around mid-band so inter-band rainbow dispersion is preserved
  const effLams: [number, number, number] = [
    refLamUm * Math.min(Math.max(bandWavelengthsUm[0] / refLamUm, 0.56), 1.68),
    refLamUm,
    refLamUm * Math.min(Math.max(bandWavelengthsUm[2] / refLamUm, 0.56), 1.68),
  ];

  const innerStepArcsec = screenPxArcsec * ((2.0 * PSF_INNER_HALF_SPAN_PX) / n); // 0.25 screen px
  const outerSpriteStepArcsec = screenPxArcsec * ((2.0 * PSF_OUTER_HALF_SPAN_PX) / n); // 1.50 screen px
  const mixedWavelengths = channelMix?.flatMap((channel) => channel.map((band) => band.wavelengthUm)) ?? [];
  const minEffLam = Math.max(Math.min(...effLams, ...mixedWavelengths) * 0.86, 0.10);
  const maxSafeStepInner = (0.44 * ((minEffLam * 1e-6) / dEff) * 206264.806247);
  const maxSafeStepOuter = (0.44 * ((minEffLam * 1e-6) / dEff) * 206264.806247);
  const effInnerStep = Math.min(innerStepArcsec, maxSafeStepInner);
  // Evaluated on 1024x1024 FFT so +-512 FFT bins covers +-512 * effOuterFftStep >= +-205 screen px (ZERO spike clipping!)
  const effOuterFftStep = Math.min(outerSpriteStepArcsec * 0.42, maxSafeStepOuter);
  const innerCoordScale = innerStepArcsec / Math.max(effInnerStep, 1e-7);
  const outerCoordScale = outerSpriteStepArcsec / Math.max(effOuterFftStep, 1e-7);

  // For ground surveys on the wide outer sprite, compute pure spider diffraction without double-blurring seeing wings
  const outerCam: PhysicalCameraConfig =
    cam.seeingFwhmArcsec > 0.05 ? { ...cam, seeingFwhmArcsec: 0.0 } : cam;

  // Compute display optics before the one-pixel aperture integration below. The point raster
  // supplies the centre of resolved stars, and instrument detector effects require calibration.
  const innerBands = [
    computePolychromaticBandPsf(cam, effLams[0], n, effInnerStep, 7, channelMix?.[0]),
    computePolychromaticBandPsf(cam, effLams[1], n, effInnerStep, 7, channelMix?.[1]),
    computePolychromaticBandPsf(cam, effLams[2], n, effInnerStep, 7, channelMix?.[2]),
  ] as const;

  const outerBands = [
    computePolychromaticBandPsf(outerCam, effLams[0], nOuterFft, effOuterFftStep, 15, channelMix?.[0]),
    computePolychromaticBandPsf(outerCam, effLams[1], nOuterFft, effOuterFftStep, 15, channelMix?.[1]),
    computePolychromaticBandPsf(outerCam, effLams[2], nOuterFft, effOuterFftStep, 15, channelMix?.[2]),
  ] as const;

  // Exact Jacobian converting per-FFT-bin probability mass (`sum == 1.0`) to screen-pixel surface brightness (`px^-2`)
  const innerFftBinPxArea = Math.pow(effInnerStep / Math.max(screenPxArcsec, 1e-7), 2.0);
  const outerFftBinPxArea = Math.pow(effOuterFftStep / Math.max(screenPxArcsec, 1e-7), 2.0);
  const apertureNode = 0.5 / Math.sqrt(3.0);
  const innerApertureOffset = apertureNode * screenPxArcsec / effInnerStep;
  const outerApertureOffset = apertureNode * screenPxArcsec / effOuterFftStep;

  // Tight physical mirror-microroughness Racine/Sandin scattering wing (steep r^-4.9 falloff -> zero 144-px Petri-dish circle!)
  const aureoleFrac = Math.min(Math.max(cam.aureoleEnergyFrac * 0.14, 0.0), 0.045);
  const rCoreA = Math.max(cam.aureoleCorePx * 0.48, 1.4);
  const gammaA = 2.45;
  const maxRatio2 = (PSF_OUTER_HALF_SPAN_PX * PSF_OUTER_HALF_SPAN_PX) / (rCoreA * rCoreA);
  const aureoleNorm =
    ((gammaA - 1.0) / (Math.PI * rCoreA * rCoreA)) /
    Math.max(1.0 - Math.pow(1.0 + maxRatio2, 1.0 - gammaA), 0.1);

  // Store 64.0 * physical `I_psf(dx_px, dy_px)` (`px^-2`) so 1e-6 far-spike wings sit well above fp16 subnormals!
  const sbScale = 64.0;
  const rgba16 = new Uint16Array(new ArrayBuffer(PSF_SPRITE_ATLAS_W * PSF_SPRITE_ATLAS_H * 4 * 2));

  for (let y = 0; y < n; y++) {
    const dyTex = y - c + 0.5;
    // 1. Left 256x256 tile: inner high-res +-32 screen px
    const dyInPx = (dyTex / n) * (2.0 * PSF_INNER_HALF_SPAN_PX);
    for (let x = 0; x < n; x++) {
      const dxTex = x - c + 0.5;
      const dxInPx = (dxTex / n) * (2.0 * PSF_INNER_HALF_SPAN_PX);
      const rInPx = Math.hypot(dxInPx, dyInPx);
      const aureoleIn =
        aureoleFrac * aureoleNorm * Math.pow(1.0 + (rInPx * rInPx) / (rCoreA * rCoreA), -gammaA);

      const gx = dxTex * innerCoordScale;
      const gy = dyTex * innerCoordScale;
      const rVal =
        ((1.0 - aureoleFrac) * (samplePsfPixel(innerBands[0], n, gx, gy, innerApertureOffset) / innerFftBinPxArea) +
          aureoleIn * 1.05) *
        sbScale;
      const gVal =
        ((1.0 - aureoleFrac) * (samplePsfPixel(innerBands[1], n, gx, gy, innerApertureOffset) / innerFftBinPxArea) +
          aureoleIn) *
        sbScale;
      const bVal =
        ((1.0 - aureoleFrac) * (samplePsfPixel(innerBands[2], n, gx, gy, innerApertureOffset) / innerFftBinPxArea) +
          aureoleIn * 0.96) *
        sbScale;

      const dstIn = (y * PSF_SPRITE_ATLAS_W + x) * 4;
      rgba16[dstIn + 0] = f32ToF16Bits(Math.min(rVal, 65000.0));
      rgba16[dstIn + 1] = f32ToF16Bits(Math.min(gVal, 65000.0));
      rgba16[dstIn + 2] = f32ToF16Bits(Math.min(bVal, 65000.0));
      rgba16[dstIn + 3] = f32ToF16Bits(Math.min(aureoleIn * sbScale, 65000.0));
    }

    // 2. Right 256x256 tile: outer wide-field +-192 screen px sampled from unclipped 1024x1024 Fraunhofer FFT!
    const dyOutPx = (dyTex / n) * (2.0 * PSF_OUTER_HALF_SPAN_PX);
    for (let x = 0; x < n; x++) {
      const dxTex = x - c + 0.5;
      const dxOutPx = (dxTex / n) * (2.0 * PSF_OUTER_HALF_SPAN_PX);
      const rOutPx = Math.hypot(dxOutPx, dyOutPx);
      const tEdge = Math.min(
        Math.max((rOutPx - PSF_OUTER_HALF_SPAN_PX * 0.42) / (PSF_OUTER_HALF_SPAN_PX * 0.56), 0.0),
        1.0,
      );
      const sEdge = tEdge * tEdge * (3.0 - 2.0 * tEdge);
      const edgeTaper = (1.0 - sEdge) * (1.0 - sEdge);
      const aureoleOut =
        aureoleFrac *
        aureoleNorm *
        Math.pow(1.0 + (rOutPx * rOutPx) / (rCoreA * rCoreA), -gammaA) *
        edgeTaper;

      const gx = dxTex * outerCoordScale;
      const gy = dyTex * outerCoordScale;
      const rVal =
        ((1.0 - aureoleFrac) * (samplePsfPixel(outerBands[0], nOuterFft, gx, gy, outerApertureOffset) / outerFftBinPxArea) * edgeTaper +
          aureoleOut * 1.05) *
        sbScale;
      const gVal =
        ((1.0 - aureoleFrac) * (samplePsfPixel(outerBands[1], nOuterFft, gx, gy, outerApertureOffset) / outerFftBinPxArea) * edgeTaper +
          aureoleOut) *
        sbScale;
      const bVal =
        ((1.0 - aureoleFrac) * (samplePsfPixel(outerBands[2], nOuterFft, gx, gy, outerApertureOffset) / outerFftBinPxArea) * edgeTaper +
          aureoleOut * 0.96) *
        sbScale;

      const dstOut = (y * PSF_SPRITE_ATLAS_W + (n + x)) * 4;
      rgba16[dstOut + 0] = f32ToF16Bits(Math.min(rVal, 65000.0));
      rgba16[dstOut + 1] = f32ToF16Bits(Math.min(gVal, 65000.0));
      rgba16[dstOut + 2] = f32ToF16Bits(Math.min(bVal, 65000.0));
      rgba16[dstOut + 3] = f32ToF16Bits(Math.min(aureoleOut * sbScale, 65000.0));
    }
  }

  return rgba16;
}

export interface DetectorRadiometryResult {
  collectingAreaM2: number;
  pixelScaleArcsec: number;
  signalElectrons: number;
  skyElectronsPerPx: number;
  darkElectronsPerPx: number;
  readVarianceElectrons2: number;
  noiseSigmaElectrons: number;
  snr: number;
  isSaturated: boolean;
  clampedSignalElectronsPerExp: number;
  excessElectronsPerExp: number;
}

/**
 * Physical AB-nanomaggy -> photoelectron radiometry & noise budget:
 *   1 nMgy = 3.631e-6 Jy = 3.631e-32 W m^-2 Hz^-1.
 *   Photon rate per unit fractional bandwidth: N_dot_gamma = (F_nu / h) * (Delta_lambda / lambda) * A_eff * QE.
 *   With 1/h = 1.5091902e33 J^-1, 1 nMgy delivers 54.800 photons s^-1 m^-2 per unit (Delta_lambda / lambda).
 */
export function evaluateDetectorElectronsAndSnr(
  cam: PhysicalCameraConfig,
  sourceFluxNmgy: number,
  bandIndex: 0 | 1 | 2 = 1,
  aperturePixels = 9.0,
  zeroPoint?: number | null,
): DetectorRadiometryResult {
  const areaM2 = computeEffectiveCollectingAreaM2(cam);
  const pxScale = computeCameraPixelScaleArcsec(cam);
  const pxAreaArcsec2 = pxScale * pxScale;
  const qe = Math.min(Math.max(cam.qeBands[bandIndex] ?? 0.85, 0.005), 1.0);
  const bw = Math.min(Math.max(cam.filterFracBandwidth, 0.02), 0.6);
  const tExp = Math.max(cam.exposureTimeSec, 1e-5);
  const nExp = Math.max(Math.round(cam.stackCount), 1);
  const totalTime = tExp * nExp;

  const PHOTONS_PER_NMGY_S_M2 = 54.7987;
  // An instrumental zero point already includes the telescope and QE.
  const nominal = PHYSICAL_CAMERA_PRESETS[cam.presetId];
  const rateFactor = zeroPoint == null ? PHOTONS_PER_NMGY_S_M2 * bw * areaM2 * qe :
    10 ** ((zeroPoint - 22.5) / 2.5) * areaM2 / computeEffectiveCollectingAreaM2(nominal);

  const signalE = Math.max(sourceFluxNmgy, 0.0) * rateFactor * totalTime;
  // Sky AB mag/arcsec^2 -> nMgy/arcsec^2 (AB ZP = 22.5 => F_nmgy = 10^((22.5 - mu_sky)/2.5))
  const skyNmgyPerArcsec2 = Math.pow(10.0, (22.5 - cam.skyMagArcsec2) / 2.5);
  const skyEPerPx = skyNmgyPerArcsec2 * pxAreaArcsec2 * rateFactor * totalTime;
  const darkEPerPx = Math.max(cam.darkCurrentEPerSec, 0.0) * totalTime;
  const readVarPerPx = nExp * cam.readNoiseElectrons * cam.readNoiseElectrons;

  const totalVar =
    signalE + Math.max(aperturePixels, 1.0) * (skyEPerPx + darkEPerPx + readVarPerPx + (cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? 0 : nExp * cam.gainEPerAdu ** 2 / 12));
  const noiseSigma = Math.sqrt(Math.max(totalVar, 1e-12));
  const snr = signalE / noiseSigma;

  // Peak pixel receives ~28% of unresolved point-source energy
  const peakSignalPerExp = (signalE / nExp) * (aperturePixels === 1 ? 1 : 0.28) + (skyEPerPx + darkEPerPx) / nExp;
  const fullWell = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? Infinity : Math.max(cam.fullWellElectrons, 100.0);
  const isSaturated = peakSignalPerExp > fullWell;
  const clampedPerExp = Math.min(peakSignalPerExp, fullWell);
  const excessPerExp = Math.max(peakSignalPerExp - fullWell, 0.0);

  return {
    collectingAreaM2: areaM2,
    pixelScaleArcsec: pxScale,
    signalElectrons: signalE,
    skyElectronsPerPx: skyEPerPx,
    darkElectronsPerPx: darkEPerPx,
    readVarianceElectrons2: readVarPerPx,
    noiseSigmaElectrons: noiseSigma,
    snr,
    isSaturated,
    clampedSignalElectronsPerExp: clampedPerExp,
    excessElectronsPerExp: excessPerExp,
  };
}

export interface StarSaturationAndSpikeMetrics {
  postExtinctionFluxNmgy: number;
  peakElectronsPerExp: number;
  isSaturated: boolean;
  saturationRadiusPx: number;
  visibleSpikeLengthPx: number;
  bleedColumnLengthPx: number;
}

/**
 * Compute post-extinction star saturation radius, visible diffraction spike reach above 2.5*sigma_sky,
 * and CCD vertical bleed length strictly from the camera's physical optics + detector parameters
 * and line-of-sight dust optical depth `tauVLos`.
 */
export function computeStarSaturationAndSpikeReach(
  cam: PhysicalCameraConfig,
  intrinsicStarFluxNmgy: number,
  tauVLos = 0.0,
  kExtBand = 1.0,
  bandIndex: 0 | 1 | 2 = 1,
): StarSaturationAndSpikeMetrics {
  const trans = Math.exp(-Math.max(tauVLos, 0.0) * Math.max(kExtBand, 0.0));
  const postFlux = Math.max(intrinsicStarFluxNmgy, 0.0) * trans;
  const rad = evaluateDetectorElectronsAndSnr(cam, postFlux, bandIndex, 1.0);
  const nExp = Math.max(Math.round(cam.stackCount), 1);
  const peakPerExp = (rad.signalElectrons / nExp) * 0.28;
  const fullWell = cam.detectorType === 'mcp' || cam.detectorType === 'ideal' ? Infinity : Math.max(cam.fullWellElectrons, 100.0);
  const isSaturated = peakPerExp > fullWell;

  // Airy/Moffat wing falls as ~ (r / r_0)^-2.4 => saturation radius grows monotonically with (peak / fullWell)^(1/2.4)
  const r0Px = 1.15;
  const satRadiusPx = isSaturated ? r0Px * Math.pow(peakPerExp / fullWell, 1.0 / 2.4) : 0.0;

  // Diffraction spike intensity along a spider vane decays as I_spike(r) ~ f_vane * S_total / (1 + (r / r_s)^2)
  // Spike remains visible out to the radius where I_spike(r) >= 2.5 * sigma_px!
  const hasVanes = cam.enableRealisticOptics && cam.spiderVanes.length > 0;
  const sigmaPxTotal = Math.sqrt(
    Math.max(rad.skyElectronsPerPx + rad.darkElectronsPerPx + rad.readVarianceElectrons2, 1.0),
  );
  let spikeLenPx = 0.0;
  if (hasVanes && rad.signalElectrons > 0) {
    const vaneEnergyFrac = Math.min(0.014 * cam.spiderVanes.length, 0.075);
    const spikePeakE = rad.signalElectrons * vaneEnergyFrac * 0.12;
    const detectThresh = 2.5 * sigmaPxTotal;
    if (spikePeakE > detectThresh) {
      spikeLenPx = Math.min(2.6 * Math.sqrt(spikePeakE / detectThresh - 1.0), PSF_OUTER_HALF_SPAN_PX);
    }
  }

  const bleedLenPx =
    isSaturated && cam.enableSaturationBleed && cam.detectorType === 'ccd'
      ? Math.min(3.5 * Math.sqrt(rad.excessElectronsPerExp / Math.max(0.02 * fullWell, 1.0)), 280.0)
      : 0.0;

  return {
    postExtinctionFluxNmgy: postFlux,
    peakElectronsPerExp: peakPerExp,
    isSaturated,
    saturationRadiusPx: satRadiusPx,
    visibleSpikeLengthPx: spikeLenPx,
    bleedColumnLengthPx: bleedLenPx,
  };
}

/**
 * Evaluate percentile-clipped target exposure multiplier from a 64-bin log2-luminance histogram
 * produced by `auto-exposure-hist.wgsl` (bin 0 = deep dark space, bins 1..63 = [-14, +8] log2 radiance).
 */
export function computeTargetExposureFromHistogram(
  bins: Uint32Array,
  cfg: AutoExposureConfig,
  baseDisplayGain: number,
): number {
  let activeWeights = 0;
  // Ignore bin 0 (pitch-black deep-space void pixels below 2^-14) unless the entire frame is empty!
  for (let b = 1; b < AUTO_EXPOSURE_HIST_BINS; b++) {
    activeWeights += bins[b] ?? 0;
  }
  if (activeWeights < 16) {
    return Math.min(Math.max(1.0, cfg.minExposureMult), cfg.maxExposureMult);
  }

  const loTarget = activeWeights * Math.min(Math.max(cfg.lowPercentile, 0.05), 0.90);
  const hiTarget = activeWeights * Math.min(Math.max(cfg.highPercentile, cfg.lowPercentile + 0.05), 0.999);
  const spanLog2 = AUTO_EXPOSURE_MAX_LOG2 - AUTO_EXPOSURE_MIN_LOG2;

  let cum = 0;
  let sumLog2 = 0.0;
  let sumW = 0.0;
  let p98Log2 = AUTO_EXPOSURE_MIN_LOG2;

  for (let b = 1; b < AUTO_EXPOSURE_HIST_BINS; b++) {
    const cnt = bins[b] ?? 0;
    if (cnt === 0) continue;
    const prevCum = cum;
    cum += cnt;
    const tBin = (b - 0.5) / (AUTO_EXPOSURE_HIST_BINS - 1);
    const binLog2 = AUTO_EXPOSURE_MIN_LOG2 + tBin * spanLog2;
    if (prevCum < hiTarget && cum >= hiTarget) {
      p98Log2 = binLog2;
    }
    const segLo = Math.max(prevCum, loTarget);
    const segHi = Math.min(cum, hiTarget);
    if (segHi > segLo) {
      const w = segHi - segLo;
      sumLog2 += w * binLog2;
      sumW += w;
    }
  }

  const meanClippedLog2 = sumW > 0 ? sumLog2 / sumW : -3.0;
  // Blend midtone geometric mean (72%) with 98.5th-percentile highlight guard (28%) so bright cores never blow out
  const meteredSceneLum = Math.pow(2.0, 0.72 * meanClippedLog2 + 0.28 * (p98Log2 - 1.8));
  const rawMult =
    cfg.targetKeyLuminance / Math.max(meteredSceneLum * Math.max(baseDisplayGain, 1e-4), 1e-6);
  return Math.min(Math.max(rawMult, cfg.minExposureMult), cfg.maxExposureMult);
}

/**
 * Stateful eye-adaptation auto-exposure controller with exact exponential log-space relaxation
 * `d(ln E)/dt = (ln E_target - ln E) / tau_adapt` and sub-1% deadband to eliminate frame-to-frame flicker.
 */
export class AutoExposureController {
  private currentMult = 1.0;
  private targetMult = 1.0;
  private initialized = false;

  get exposureMultiplier(): number {
    return this.currentMult;
  }

  get targetMultiplier(): number {
    return this.targetMult;
  }

  reset(initialMult = 1.0): void {
    this.currentMult = initialMult;
    this.targetMult = initialMult;
    this.initialized = false;
  }

  updateFromHistogram(
    bins: Uint32Array,
    cfg: AutoExposureConfig,
    baseDisplayGain: number,
    dtSec: number,
  ): number {
    if (!cfg.enabled) {
      this.currentMult = cfg.manualExposureMult;
      this.targetMult = cfg.manualExposureMult;
      this.initialized = true;
      return this.currentMult;
    }
    const nextTarget = computeTargetExposureFromHistogram(bins, cfg, baseDisplayGain);
    // 0.8% log deadband prevents tiny sub-bin Monte Carlo/movement jitter from causing micro-flicker
    if (!this.initialized) {
      this.targetMult = nextTarget;
      this.currentMult = nextTarget;
      this.initialized = true;
      return this.currentMult;
    }
    if (Math.abs(Math.log(nextTarget / Math.max(this.targetMult, 1e-6))) > 0.008) {
      this.targetMult = nextTarget;
    }
    return this.stepTowardsTarget(cfg, dtSec);
  }

  stepTowardsTarget(cfg: AutoExposureConfig, dtSec: number): number {
    if (!cfg.enabled) {
      this.currentMult = cfg.manualExposureMult;
      return this.currentMult;
    }
    const tau = Math.max(cfg.adaptationTimeSec, 0.05);
    const dt = Math.min(Math.max(dtSec, 0.0), 1.0);
    const alpha = 1.0 - Math.exp(-dt / tau);
    const logCur = Math.log(Math.max(this.currentMult, 1e-6));
    const logTgt = Math.log(Math.max(this.targetMult, 1e-6));
    this.currentMult = Math.exp(logCur + (logTgt - logCur) * alpha);
    return this.currentMult;
  }
}
