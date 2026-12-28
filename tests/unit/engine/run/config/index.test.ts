import { describe, expect, it } from 'vitest';
import { CLIPMAP_CELL } from '../../../../../src/universe/web/clipmap';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { ELLIPTICAL_BASE, SCENARIO_ALIASES, SCENARIO_RECIPES } from '../../../../../src/makers/cosmos/galaxy/presets/scenario-recipes';
import { INITIAL_SCENARIO } from '../../../../../src/engine/run/config/initial-scenario';
import { OBS } from '../../../../../src/engine/run/config/observation';
import { PARAMS } from '../../../../../src/engine/run/config/galaxy-defaults';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/run/config/physical-cameras.gen';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { REGISTERED_BANDS } from '../../../../../src/makers/cosmos/galaxy/spectrum/bands.gen';
import { SURVEY_PRESETS } from '../../../../../src/makers/cosmos/galaxy/spectrum/survey-presets.gen';
import { TIERS } from '../../../../../src/makers/cosmos/galaxy/quality-tiers';
import { ALL_SCENARIOS } from '../../../../../src/makers/cosmos/galaxy/presets/index';

describe('the engine\'s settings', () => {
  const scenes = new Set(ALL_SCENARIOS.map(s => s.id)), bands = new Set(REGISTERED_BANDS.map(b => b.id));

  it('starts with a scene, an instrument and a quality that exist', () => {
    expect(scenes).toContain(INITIAL_SCENARIO);
    expect(Object.keys(SURVEY_PRESETS)).toContain(OBS.surveyPreset);
    expect(Object.keys(TIERS)).toContain(PARAMS.qualityTier);
  });

  it('has every scene and band once, and every other name of a scene leads to one', () => {
    expect(new Set(SCENARIO_RECIPES.map(r => r.id)).size).toBe(SCENARIO_RECIPES.length);
    expect(bands.size).toBe(REGISTERED_BANDS.length);
    for (const [name, id] of Object.entries(SCENARIO_ALIASES)) expect(scenes, name).toContain(id);
  });

  it('gives every survey a camera and bands that exist', () => {
    for (const [id, s] of Object.entries(SURVEY_PRESETS)) {
      expect(Object.keys(PHYSICAL_CAMERA_PRESETS), id).toContain(s.camera);
      for (const b of s.bandIds ?? []) expect(bands, id).toContain(b);
    }
  });

  it('holds numbers only where the galaxy needs them, and each quality has more than the one below', () => {
    for (const [id, p] of Object.entries({ ...PRESETS, ELLIPTICAL_BASE })) for (const [k, v] of Object.entries(p)) if (typeof v === 'number') expect(Number.isFinite(v), `${id}.${k}`).toBe(true);
    const by = [TIERS.scrub, TIERS.laptop_32k, TIERS.desktop_96k, TIERS.ultra_180k];
    for (let i = 1; i < by.length; i++) for (const k of Object.keys(by[i]!) as (keyof typeof TIERS.scrub)[]) expect(by[i]![k], k).toBeGreaterThan(by[i - 1]![k]);
  });

  it('shows no developer drawing by itself, and keeps the size of a cell the shaders have', () => {
    expect(DEBUG).toMatchObject({ shaderDebugMode: 0, showAxesAndDustBox: false, showOctree: false });
    expect(CLIPMAP_CELL).toBe(.8);
  });
});
