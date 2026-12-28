import { SURVEY_PRESETS } from '../../../../../src/makers/galaxy/spectrum/spectra';
import type { ObsState } from '../../../../../src/makers/galaxy/obs';

export function makeTestObs(): ObsState {
  const s = SURVEY_PRESETS.sdss_opt;
  return {
    surveyPreset: 'sdss_opt',
    bandIds: [...s.bandIds] as [string, string, string],
    bandWavelengthsUm: [...s.wavelengthsUm] as [number, number, number],
    bandLabels: [...s.bandLabels] as [string, string, string],
    distanceMpc: 100,
    redshiftZ: 0.023,
    enableDust: true,
    presentMode: 1,
    provenanceFilter: -1,
  };
}
