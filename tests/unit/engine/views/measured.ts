/** Galaxies under the measured laws (src/makers/galaxy/generator/index.ts), for tests that hold those and not the accepted look. */
import { findScenario as accepted, withGenerator } from '../../../../src/makers/galaxy/presets/index';
import { PRESETS as ACCEPTED } from '../../../../src/makers/galaxy/presets/galaxies';
import type { GalaxyScenarioSpec } from '../../../../src/makers/galaxy/presets/index';

export const PRESETS = Object.fromEntries(Object.entries(ACCEPTED).map(([k, p]) => [k, { ...p, generator: 'measured' as const }])) as unknown as typeof ACCEPTED;
export const findScenario = (id: string): GalaxyScenarioSpec => { const s = accepted(id); return { ...s, params: withGenerator(s.params, 'measured') }; };
