import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { decodeStateFromHash, encodeStateToHash, parseGalaxyState, snapshotViewportState } from '../../src/engine/export';
import { PRESETS } from '../../src/makers/galaxy/galaxy-presets';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import { makeDefaultDebugConfig, makeDefaultObs } from '../../src/session/defaults';
import { defaultSessionState } from '../../src/session/renderer-session';
import { createSchema } from '../../src/ui/schema';
import { fakeSession } from './interface/rig';

it('leaves retired settings out of new presets, old saves and shared links', () => {
  const old = { godRayStrength: 1, exposureScale: 2, dustStepsPerSlab: 4, adaptationTimeSec: 1 };
  const defaults = defaultSessionState(640, 480, 'spiral');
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

it('offers the two diagnostic views and drops controls without readers', () => {
  const schema = readFileSync('src/ui/schema.ts', 'utf8');
  expect(schema).not.toMatch(/\b(?:boxyA4|requires|segmented)\b/);
  const session = fakeSession();
  const controls = createSchema(session, { applyPreset() {}, runSurprise() {}, togglePointerLock() {}, switchCameraMode() {} });
  const view = controls.find(c => c.id === 'shaderDebugMode')!;
  for (const [label, mode] of [['Stellar population', 4], ['Overdraw', 5]] as const) {
    view.write!(view.options![label]!);
    expect(session.obs.shaderDebugMode).toBe(mode);
    expect(session.debug.shaderDebugMode).toBe(mode);
  }
  for (const id of ['universeSky', 'compactBackground', 'deepFieldDensity', 'godRayStrength']) {
    expect(controls.some(c => c.id === id)).toBe(false);
  }
  const parity = readFileSync('tests/webgpu-parity.spec.ts', 'utf8');
  expect(parity).not.toMatch(/\b(?:godRayStrength|deepFieldDensity)\b/);
  expect(parity).toContain('setObs({ volumetricScattering: 0.0 })');
  for (const preset of Object.values(PRESETS)) expect(preset).not.toHaveProperty('boxyA4');
});

it('resolves the survey recipe at generation time and leaves blur to the optics', () => {
  for (const survey of Object.values(SURVEY_PRESETS)) {
    expect(survey).not.toHaveProperty('displayPsfSigmaPx');
    expect(survey).not.toHaveProperty('recipe');
  }
  expect(SURVEY_PRESETS.galex_uv.bandIds).toHaveLength(3);
});
