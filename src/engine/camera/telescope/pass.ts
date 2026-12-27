import type { PhysicalCameraConfig, TonemapOperatorId } from '../optics';
import { PHYSICAL_CAMERA_PRESETS } from '../../config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../../makers/galaxy/spectrum/bands.gen';
import { SURVEY_PRESETS } from '../../../makers/galaxy/spectrum/survey-presets.gen';
import type { SurveyPresetConfig } from '../../../makers/galaxy/spectrum/spectra';
import type { STAGE_TAPS } from '../observe/stages';

/** O4 places light before detection, charge in the detector and pipeline effects in calibration. */
export type Artefact =
  | { stage: typeof STAGE_TAPS.propagation; kind: 'satelliteTrail' }
  | { stage: typeof STAGE_TAPS.telescope; kind: 'ghost' | 'wisp' | 'claw' }
  | { stage: typeof STAGE_TAPS.detector; kind: 'cosmicRay' | 'bleed' | 'persistence' }
  | { stage: typeof STAGE_TAPS.calibration; kind: 'saturationInterpolation' | 'skySubtraction' };

/**
 * O1 instrument at the camera. J4 supplies the pupil, aperture and focal length (m), detector
 * pitch (µm), exposure (s), gain (e⁻/ADU), RMS read noise and full well (e⁻), and fractional QE
 * in survey band order. Use computeCameraPixelScaleArcsec(camera) for native arcsec/pixel.
 * S owns registry band ids and wavelengths (µm). O2 normalises one PSF per band for points
 * and diffuse light alike. Only O5 applies channelMix, RGB weights, displayGain and Lupton Q
 * after calibration to nMgy/pixel. Legacy display blur and spike flags do not define the PSF.
 */
export interface TelescopePreset {
  readonly camera: Readonly<PhysicalCameraConfig>;
  readonly psfModel: 'computePolychromaticBandPsf';
  readonly survey: Readonly<SurveyPresetConfig>;
  readonly stretch: TonemapOperatorId;
  readonly artefacts: readonly Artefact[];
}

export type TelescopeId = 'sdss' | 'hst' | 'jwst' | 'euclid';

/** O1 bindings to generated data. O4 supplies rates. No session selects these bindings yet. */
export const TELESCOPE_PRESETS = {
  sdss: {
    camera: PHYSICAL_CAMERA_PRESETS.sdss_2p5m,
    psfModel: 'computePolychromaticBandPsf',
    survey: SURVEY_PRESETS.sdss_opt,
    stretch: 'lupton_asinh',
    artefacts: [
      { stage: 'scene', kind: 'satelliteTrail' },
      { stage: 'optics', kind: 'ghost' },
      { stage: 'detector', kind: 'cosmicRay' },
      { stage: 'calibrated', kind: 'saturationInterpolation' },
      { stage: 'calibrated', kind: 'skySubtraction' },
    ],
  },
  hst: {
    camera: PHYSICAL_CAMERA_PRESETS.hst_acs,
    psfModel: 'computePolychromaticBandPsf',
    survey: SURVEY_PRESETS.hst_true_halpha,
    stretch: 'lupton_asinh',
    artefacts: [
      { stage: 'optics', kind: 'ghost' },
      { stage: 'detector', kind: 'cosmicRay' },
      { stage: 'detector', kind: 'bleed' },
    ],
  },
  jwst: {
    camera: PHYSICAL_CAMERA_PRESETS.jwst_nircam,
    psfModel: 'computePolychromaticBandPsf',
    survey: SURVEY_PRESETS.jwst_nircam,
    stretch: 'lupton_asinh',
    artefacts: [
      { stage: 'optics', kind: 'wisp' },
      { stage: 'optics', kind: 'claw' },
      { stage: 'detector', kind: 'cosmicRay' },
      { stage: 'detector', kind: 'persistence' },
    ],
  },
  euclid: {
    camera: PHYSICAL_CAMERA_PRESETS.euclid_vis,
    psfModel: 'computePolychromaticBandPsf',
    survey: SURVEY_PRESETS.euclid_ero,
    stretch: 'lupton_asinh',
    artefacts: [
      { stage: 'optics', kind: 'ghost' },
      { stage: 'detector', kind: 'cosmicRay' },
      { stage: 'detector', kind: 'bleed' },
    ],
  },
} as const satisfies Record<TelescopeId, TelescopePreset>;

/** Only declared composites switch instruments. Custom channels and
 * explicitly substituted hardware keep their own pupil and detector. */
export function bandCamera(camera: PhysicalCameraConfig, id: import('../../../makers/galaxy/types').SurveyPresetId | undefined, um: number) {
  if (!id || id === 'custom_bands' || id === 'custom_lambda') return camera;
  const survey = SURVEY_PRESETS[id];
  if (survey.camera !== camera.presetId || !survey.bandCameras) return camera;
  for (const [band, key] of Object.entries(survey.bandCameras)) {
    if (REGISTERED_BANDS.find(b => b.id === band)?.effectiveWavelengthUm === um)
      return PHYSICAL_CAMERA_PRESETS[key];
  }
  return camera;
}
