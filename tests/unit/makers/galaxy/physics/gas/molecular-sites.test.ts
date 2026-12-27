import { expect, it } from 'vitest';
import { findScenario } from '../../../../engine/views/measured';
import { PRESETS } from '../../../../engine/views/measured';
import { molecularSite } from '../../../../../../src/makers/galaxy/physics/gas/clouds';
import type { GasMasses } from '../../../../../../src/makers/galaxy/physics/gas/masses';
import { GasProfiles } from '../../../../../../src/makers/galaxy/physics/gas/profiles';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';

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

it('sweeps the molecular gas of any bar by its strength and age, keeping the mass', () => {
  const masses = { mH2: 2e9, mHI: 6e9, mHIH: 4.4e9, seed: 1 } as unknown as GasMasses;
  const make = (strength: number, ageGyr: number, length = 4) => new GasProfiles(3, masses, 12, false, { length, strength, ageGyr });
  const none = make(0, 8), old = make(1, 8), young = make(1, .1), weak = make(.3, 1);
  for (const g of [old, young, weak]) {
    let sum = 0;
    for (let r = .0005; r < 60; r += .001) sum += g.sigmaH2(r) * 2 * Math.PI * r * .001 * 1e6;
    expect(sum / masses.mH2).toBeCloseTo(1, 2);
    expect(g.outside('H2', 0) / masses.mH2).toBeCloseTo(1, 3);
    for (const share of [.9, .5, .1]) expect(g.outside('H2', g.molecularRadius(share, 0)) / masses.mH2).toBeCloseTo(share, 2);
    expect(g.sigmaH2(3.999) / g.sigmaH2(4.001)).toBeCloseTo(1, 2);
  }
  expect(none.swept).toBeUndefined();
  const left = (g: GasProfiles) => (g.sigmaH2(2) / g.sigmaH2(4.01)) / (none.sigmaH2(2) / none.sigmaH2(4.01));
  expect(left(old)).toBeLessThan(.1);
  expect(left(young)).toBeGreaterThan(left(old) + .5);
  expect(left(weak)).toBeGreaterThan(left(old) + .5);
  // The Milky Way's own measured profile in bar lengths.
  const mw = new GasProfiles(3, masses, 12, true), same = make(1, 8, 5);
  for (const r of [2, 3, 4]) expect((same.sigmaH2(r) / same.sigmaH2(4.99)) / (mw.sigmaH2(r) / mw.sigmaH2(4.99))).toBeCloseTo(1, 1);
});
