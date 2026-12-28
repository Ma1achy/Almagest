import type { TonemapOperatorId } from '../optics';
import type { PhysicalCameraConfig } from '../../../run/config/camera';
import { PHYSICAL_CAMERA_PRESETS } from '../../../run/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../../../makers/cosmos/galaxy/spectrum/bands.gen';
import { SURVEY_PRESETS } from '../../../../makers/cosmos/galaxy/spectrum/survey-presets.gen';
import type { SurveyPresetConfig } from '../../../../makers/cosmos/galaxy/spectrum/spectra';
import type { STAGE_TAPS } from '../observe/stages';

export type Artefact =
  | { stage: typeof STAGE_TAPS.propagation; kind: 'satelliteTrail' }
  | { stage: typeof STAGE_TAPS.telescope; kind: 'ghost' | 'wisp' | 'claw' }
  | { stage: typeof STAGE_TAPS.detector; kind: 'cosmicRay' | 'bleed' | 'persistence' }
  | { stage: typeof STAGE_TAPS.calibration; kind: 'saturationInterpolation' | 'skySubtraction' };

export interface TelescopePreset {
  readonly camera: Readonly<PhysicalCameraConfig>;
  readonly psfModel: 'computePolychromaticBandPsf';
  readonly survey: Readonly<SurveyPresetConfig>;
  readonly stretch: TonemapOperatorId;
  readonly artefacts: readonly Artefact[];
}

export type TelescopeId = 'sdss' | 'hst' | 'jwst' | 'euclid';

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

export function bandCamera(camera: PhysicalCameraConfig, id: import('../../../../makers/cosmos/galaxy/types').SurveyPresetId | undefined, um: number) {
  if (!id || id === 'custom_bands' || id === 'custom_lambda') return camera;
  const survey = SURVEY_PRESETS[id];
  if (survey.camera !== camera.presetId || !survey.bandCameras) return camera;
  for (const [band, key] of Object.entries(survey.bandCameras)) {
    if (REGISTERED_BANDS.find(b => b.id === band)?.effectiveWavelengthUm === um)
      return PHYSICAL_CAMERA_PRESETS[key];
  }
  return camera;
}
