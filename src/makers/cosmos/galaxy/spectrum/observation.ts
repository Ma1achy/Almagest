import type { ObsState } from '../obs';
import { coneBands } from '../../../../core/physics/light/filters/cones';
import { REGISTERED_BANDS } from './bands.gen';
import { SURVEY_PRESETS } from './survey-presets.gen';
import { wavelengths } from './emission/stellar-spectra';

export type BandObservation = Pick<ObsState,
  | 'bandIds' | 'bandPalette' | 'bandTint' | 'bandWavelengthsUm' | 'bandWhiteK' | 'bandWidths'
  | 'displayGainMult' | 'distanceMpc' | 'exposureProgram' | 'filmDevice' | 'halphaNarrowbandWeight'
  | 'look' | 'luptonQ' | 'presentMode' | 'redshiftZ' | 'showAtRest' | 'surveyPreset'
> & Partial<Pick<ObsState, 'bandLabels'>>;

export const bands = new Map([...REGISTERED_BANDS, ...coneBands(wavelengths)].map(b => [b.id, b as RegisteredBandInfo]));
export interface RegisteredBandInfo {
  id: string;
  svoFilterId: string;
  effectiveWavelengthUm: number;
  psfFwhmArcsec?: number;
  qe?: number;
  gainEPerAdu?: number;
  cruciform?: number;
  psfWavelengthsUm?: readonly number[];
  pivotWavelengthUm: number;
  instrument: string;
  throughputKind: string;
  response: 'energy' | 'photon';
  weights: [number, number][];
  zeroPoint: number | null;
  skyMagArcsec2?: number;
  darkCurrentEPerSec?: number;
}

// source: SVO effective wavelengths for registered filters.
export function resolveBandWavelengthsUm(obs: BandObservation): [number, number, number] {
  if (obs.surveyPreset === 'custom_lambda') {
    return [
      obs.bandWavelengthsUm[0] ?? 0.75,
      obs.bandWavelengthsUm[1] ?? 0.55,
      obs.bandWavelengthsUm[2] ?? 0.44,
    ];
  }
  const isDisplay = obs.presentMode === 1;
  const preset =
    obs.surveyPreset !== 'custom_bands' ? SURVEY_PRESETS[obs.surveyPreset] : null;
  if (isDisplay && preset && !obs.exposureProgram) {
    return [...preset.wavelengthsUm] as [number, number, number];
  }
  const out: [number, number, number] = [0.75, 0.55, 0.44];
  const fallbacks = [0.75, 0.55, 0.44] as const;
  for (let c = 0; c < 3; c++) {
    const bid = obs.bandIds[c] ?? '';
    const entry = bands.get(bid);
    out[c] = entry ? entry.effectiveWavelengthUm : (obs.bandWavelengthsUm[c] ?? fallbacks[c]!);
  }
  return out;
}

export function bandRedshift(obs: Pick<ObsState, 'look' | 'showAtRest' | 'redshiftZ'>): number {
  return obs.look && obs.showAtRest ? 0 : obs.redshiftZ;
}
