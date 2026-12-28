// source: src/makers/galaxy/generator/index.ts, measured galaxy laws
import { findScenario as accepted, withGenerator } from '../../../../../src/makers/galaxy/presets/index';
import { PRESETS as ACCEPTED } from '../../../../../src/makers/galaxy/presets/galaxies';
import type { GalaxyScenarioSpec } from '../../../../../src/makers/galaxy/presets/index';

export const PRESETS = { ...ACCEPTED };
for (const key of Object.keys(ACCEPTED) as (keyof typeof ACCEPTED)[]) {
  PRESETS[key] = { ...ACCEPTED[key], generator: 'measured' };
}
export const findScenario = (id: string): GalaxyScenarioSpec => { const s = accepted(id); return { ...s, params: withGenerator(s.params, 'measured') }; };
