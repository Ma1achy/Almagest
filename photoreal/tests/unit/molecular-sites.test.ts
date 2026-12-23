import { expect, it } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { molecularSite } from '../../src/photometric/physics/gas/clouds';

it('places molecular clouds by the galaxy\'s own molecular profile', () => {
  const gas = buildGalaxyStructureContext(findScenario('milky_way')!.params).gas!, g = gas.tables.profiles, n = 4000;
  const r = Array.from({ length: n }, (_, i) => molecularSite(gas, i, 11).r);
  for (const edge of [.3, 1, 2.5, 4, 5, 6, 8, 11]) {
    const share = r.filter(x => x > edge).length / n;
    expect(Math.abs(share - g.outside('H2', edge) / g.masses.mH2)).toBeLessThan(.03);
  }
});
