import { expect, it } from 'vitest';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { SCENARIO_BY_ID } from '../../src/makers/galaxy/presets';
import { AnalyticDiscGas } from '../../src/makers/galaxy/physics/gas/gas-field';
import { reviveGas } from '../../src/engine/volume/revive';

// The catalogue worker posts the structure context: the tree host gets a
// structured clone of the gas and must read the same field from it.
it('revives a worker-cloned gas field to the generator field', () => {
  const live = generateProceduralSplats(SCENARIO_BY_ID.get('milky_way')!.params).structureCtx;
  const gas = live.gas!;
  const clone = structuredClone(live);
  expect(clone.gas instanceof AnalyticDiscGas).toBe(false);
  const back = reviveGas(clone).gas!;
  expect(back.tables.vertical).toBe(clone.gas!.tables.vertical);
  expect(back instanceof AnalyticDiscGas).toBe(true);
  expect(back.solarLayer).toEqual(gas.solarLayer);
  expect(back.referenceDensity).toBe(gas.referenceDensity);
  expect(back.tables.vertical).toEqual(gas.tables.vertical);
  for (const [x, y, z] of [[0.3, 0.1, 0.01], [2.1, -1.4, 0.05], [-4, 0.5, -0.2], [0.05, 0.02, 0.4]] as const) {
    expect(back.dustRho(x, y, z)).toBeCloseTo(gas.dustRho(x, y, z), 12);
    expect(back.rho('H2', x, y, z)).toBeCloseTo(gas.rho('H2', x, y, z), 12);
  }
  expect(back.model.sample('omega', 3)).toBe(gas.model.sample('omega', 3));
});
