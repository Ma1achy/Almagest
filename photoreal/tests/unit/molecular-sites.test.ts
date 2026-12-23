import { expect, it } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { PRESETS } from '../../src/photometric/procedural';
import { molecularSite } from '../../src/photometric/physics/gas/clouds';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';

it.each([['milky_way', findScenario('milky_way')!.params], ['spiral', PRESETS.spiral]] as const)(
  'births and clouds of %s follow its molecular mass with radius', (_, params) => {
    const gas = buildGalaxyStructureContext(params, true).gas!, seed = params.seed >>> 0, n = 4096;
    const r = Array.from({ length: n }, (_, i) => molecularSite(gas, i, seed).r).sort((a, b) => a - b);
    const g = gas.tables.profiles, all = g.outside('H2', 0);
    // Kolmogorov distance between the drawn radii and the mass inside them.
    const d = Math.max(...r.map((x, i) => Math.abs((i + .5) / n - (1 - g.outside('H2', x) / all))));
    expect(d).toBeLessThan(.03);
  });

it('places molecular clouds by the galaxy\'s own molecular profile', () => {
  const gas = buildGalaxyStructureContext(findScenario('milky_way')!.params).gas!, g = gas.tables.profiles, n = 4000;
  const r = Array.from({ length: n }, (_, i) => molecularSite(gas, i, 11).r);
  for (const edge of [.3, 1, 2.5, 4, 5, 6, 8, 11]) {
    const share = r.filter(x => x > edge).length / n;
    expect(Math.abs(share - g.outside('H2', edge) / g.masses.mH2)).toBeLessThan(.03);
  }
});
