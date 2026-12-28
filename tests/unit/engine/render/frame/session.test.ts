import { describe, expect, it } from 'vitest';
import {
  decodeStateFromHash,
  encodeStateToHash,
  parseGalaxyState,
  snapshotViewportState,
} from '../../../../../src/engine/render/frame/export';
import { ALL_SCENARIOS } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { scenarioState } from '../../run/config/scenario-state';

describe('default session state', () => {
  it('has no Milky Way foreground in the default session or any preset', () => {
    const { params, obs } = scenarioState(640, 480, 'spiral');
    expect(obs).not.toHaveProperty('enableMilkyWayStars');
    for (const scenario of ALL_SCENARIOS) {
      expect(scenario.obsPatch, scenario.id).not.toHaveProperty('enableMilkyWayStars');
    }
    const sceneParams = [
      ['default session', params] as const,
      ...Object.entries(PRESETS),
      ...ALL_SCENARIOS.map((scenario) => [scenario.id, scenario.params] as const),
    ];
    for (const [name, preset] of sceneParams) {
      expect(preset.nFgStars, name).toBe(0);
      expect(preset, name).not.toHaveProperty('ovStar');
      expect(preset, name).not.toHaveProperty('ovStarDist');
      expect(preset, name).not.toHaveProperty('ovStarAngleDeg');
    }
  });

  it.each(['v2', 'v3', 'v4', 'v5'] as const)(
    'ignores removed foreground fields in saved %s scenes and links',
    (version) => {
      const defaults = scenarioState(640, 480, 'spiral');
      const state = {
        ...defaults,
        version: `galaxy-jepa-s0-${version}` as const,
        params: { ...defaults.params, nFgStars: 2 },
      };
      const saved = {
        ...state,
        params: { ...state.params, ovStar: 0.8, ovStarDist: 1.75, ovStarAngleDeg: 35 },
        obs: { ...state.obs, enableMilkyWayStars: true },
      };
      const restored = parseGalaxyState(JSON.stringify(saved));
      expect(restored.params).toMatchObject(state.params);
      expect(restored.obs).toEqual(state.obs);
      expect(restored.params).not.toHaveProperty('ovStar');
      expect(restored.params).not.toHaveProperty('ovStarDist');
      expect(restored.params).not.toHaveProperty('ovStarAngleDeg');
      expect(decodeStateFromHash(encodeStateToHash(saved))).toEqual(restored);
      expect(snapshotViewportState(saved, null)).toEqual(snapshotViewportState(state, null));
    },
  );
});
