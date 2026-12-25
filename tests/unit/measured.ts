/** Galaxies under the measured laws (src/photometric/generator/index.ts), for tests that hold those and not the accepted look. */
import { findScenario as accepted, withGenerator } from '../../src/photometric/presets';
import { PRESETS as ACCEPTED } from '../../src/photometric/generated/config';
import type { GalaxyScenarioSpec } from '../../src/photometric/presets';

export const PRESETS = Object.fromEntries(Object.entries(ACCEPTED).map(([k, p]) => [k, { ...p, generator: 'measured' as const }])) as unknown as typeof ACCEPTED;
export const findScenario = (id: string): GalaxyScenarioSpec => { const s = accepted(id); return { ...s, params: withGenerator(s.params, 'measured') }; };
