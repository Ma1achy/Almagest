// source: src/makers/cosmos/galaxy/generator/index.ts, measured galaxy laws
import { findScenario as accepted, withGenerator, type GalaxyScenarioSpec } from '../../../src/makers/cosmos/galaxy/presets/index';
import { PRESETS as ACCEPTED } from '../../../src/makers/cosmos/galaxy/presets/galaxies';

export const PRESETS = { ...ACCEPTED };
for (const key of Object.keys(ACCEPTED) as (keyof typeof ACCEPTED)[]) {
  PRESETS[key] = { ...ACCEPTED[key], generator: 'measured' };
}

export const MEASURED = {
  spiral: PRESETS.spiral,
  barred: PRESETS.barred,
  elliptical: PRESETS.elliptical,
  antennae_merger: PRESETS.antennae_merger,
};

export const findScenario = (id: string): GalaxyScenarioSpec => {
  const scenario = accepted(id);
  return { ...scenario, params: withGenerator(scenario.params, 'measured') };
};
