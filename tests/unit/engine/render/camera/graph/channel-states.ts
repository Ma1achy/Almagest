import { library } from '../../../../../../src/engine/render/camera/graph/observe';
import { installIdeal, installLook } from '../../../../../../src/engine/render/camera/graph/ideal';
import { LOOKS, type LookId } from '../../../../../../src/engine/render/camera/graph/looks';
import { SURVEY_PRESETS } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import type { SurveyPresetId } from '../../../../../../src/makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../../../src/makers/cosmos/galaxy/obs';
import { scenarioState } from '../../../run/config/scenario-state';

const start = () => structuredClone(scenarioState(64, 64).obs);

export function otherStates(): Record<string, ObsState> {
  const out: Record<string, ObsState> = {};
  const add = (name: string, set: (o: ObsState) => void) => {
    for (const presentMode of [1, 2] as const) for (const redshiftZ of [0, .02]) {
      const o = start();
      installIdeal(o);
      set(o);
      o.presentMode = presentMode;
      o.redshiftZ = redshiftZ;
      out[`${name}, ${presentMode}, z ${redshiftZ}`] = o;
    }
  };
  add('ideal', () => {});
  for (const [id, s] of Object.entries(SURVEY_PRESETS)) add(id, o => Object.assign(o, { surveyPreset: id as SurveyPresetId, bandIds: [...s.bandIds], bandWavelengthsUm: [...s.wavelengthsUm] }));
  for (const d of library) if ('film' in d) add(`film ${d.film}`, o => { o.filmDevice = d.film; });
  for (const um of [.0001, .15, .5, .6563, 2.2, 24, 210000]) add(`${um} um`, o => Object.assign(o, { surveyPreset: 'custom_lambda', bandWavelengthsUm: [um, um, um] }));
  return out;
}

export const lookState = (look: LookId, redshiftZ = 0) => { const o = start(); installLook(o, look); o.redshiftZ = redshiftZ; return o; };
export const lookIds = Object.keys(LOOKS) as LookId[];
