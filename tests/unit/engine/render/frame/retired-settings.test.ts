import { expect, it } from 'vitest';
import { decodeStateFromHash, encodeStateToHash, parseGalaxyState, snapshotViewportState } from '../../../../../src/engine/render/frame/export';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { SURVEY_PRESETS } from '../../../../../src/makers/cosmos/galaxy/spectrum/survey-presets.gen';
import { makeDefaultDebugConfig, makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { scenarioState } from '../../run/config/scenario-state';

it('leaves retired settings out of new presets, old saves and shared links', () => {
  const old = { godRayStrength: 1, exposureScale: 2, dustStepsPerSlab: 4, adaptationTimeSec: 1 };
  const defaults = scenarioState(640, 480, 'spiral');
  const saved = {
    ...defaults, version: 'galaxy-jepa-s0-v5' as const,
    params: { ...defaults.params, photometricLit: true, boxyA4: .01 },
    obs: { ...defaults.obs, ...old, displayGainMult: 2 },
  };
  expect(makeDefaultDebugConfig()).not.toHaveProperty('showFlyReticle');
  const overlay = { ...makeDefaultDebugConfig(), showOctree: true, fillCells: true, showFlyReticle: true };
  const snapshot = snapshotViewportState(saved, overlay).debugOverlay;
  expect(snapshot).toMatchObject({ showOctree: true, fillCells: true });
  expect(snapshot).not.toHaveProperty('showFlyReticle');
  for (const preset of Object.values(PRESETS)) expect(preset).not.toHaveProperty('photometricLit');
  for (const key of Object.keys(old)) expect(makeDefaultObs()).not.toHaveProperty(key);
  for (const state of [parseGalaxyState(JSON.stringify(saved)), decodeStateFromHash(encodeStateToHash(saved))!]) {
    expect(state.params).not.toHaveProperty('photometricLit');
    expect(state.params).not.toHaveProperty('boxyA4');
    for (const key of Object.keys(old)) expect(state.obs).not.toHaveProperty(key);
    expect(state.obs.displayGainMult).toBe(2);
  }
});

it('resolves the survey recipe at generation time and leaves blur to the optics', () => {
  for (const survey of Object.values(SURVEY_PRESETS)) {
    expect(survey).not.toHaveProperty('displayPsfSigmaPx');
    expect(survey).not.toHaveProperty('recipe');
  }
  expect(SURVEY_PRESETS.galex_uv.bandIds).toHaveLength(3);
});
