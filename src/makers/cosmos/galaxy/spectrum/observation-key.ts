import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { ObsState } from '../obs';

export type BandObservation = Pick<ObsState,
  | 'bandIds' | 'bandPalette' | 'bandTint' | 'bandWavelengthsUm' | 'bandWhiteK' | 'bandWidths'
  | 'displayGainMult' | 'distanceMpc' | 'exposureProgram' | 'filmDevice' | 'halphaNarrowbandWeight'
  | 'look' | 'luptonQ' | 'presentMode' | 'redshiftZ' | 'showAtRest' | 'surveyPreset'
> & Partial<Pick<ObsState, 'bandLabels'>> & Pick<Bands, 'filters'>;

export function bandRedshift(obs: Pick<ObsState, 'look' | 'showAtRest' | 'redshiftZ'>): number {
  return obs.look && obs.showAtRest ? 0 : obs.redshiftZ;
}

export function channelWidths(obs: BandObservation): readonly (number | null)[] | undefined {
  const film = obs.presentMode === 1 && obs.filmDevice && obs.filmDevice !== 'telescope';
  return obs.surveyPreset === 'custom_lambda' && !film && obs.bandWidths?.some(w => w != null) ? [...obs.bandWidths] : undefined;
}

export function transportKey(obs: BandObservation): string {
  return [obs.filmDevice ?? '', obs.presentMode, obs.surveyPreset, obs.bandIds.join(','),
  obs.bandWavelengthsUm.join(','), obs.bandWidths?.join(',') ?? '', obs.distanceMpc, obs.redshiftZ,
  bandRedshift(obs), obs.halphaNarrowbandWeight ?? '', ...obs.bandPalette ? [JSON.stringify(obs.bandPalette)] : [], ...obs.filters?.map(({ id }) => id) ?? []].join(
    ':');
}
