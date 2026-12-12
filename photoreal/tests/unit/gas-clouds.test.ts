import { expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { galaxyInput } from '../../src/photometric/physics/galaxy-model';
import { GalaxyPotential } from '../../src/photometric/physics/potential';
import { AnalyticDiscGas } from '../../src/photometric/physics/gas/gas-field';
import { above, cloudCatalogue, cloudSigma, spectrum } from '../../src/photometric/physics/gas/clouds';

it('retains each resolved rank and location as the cloud pool grows', () => {
  const p = PRESETS.spiral;
  const m = new GalaxyPotential(galaxyInput(p, true));
  const field = new AnalyticDiscGas(m, m.profiles!, buildGalaxyStructureContext(p));
  const a = cloudCatalogue(field, 512, p.seed);
  expect(a.length).toBe(512);
  expect(a).toEqual(cloudCatalogue(field, 1024, p.seed).slice(0, 512));
  expect(a.every((c, i) => c.sigmaV > 0 && (!i || c.mass <= a[i - 1]!.mass))).toBe(true);
  expect(cloudSigma(2, 1) / cloudSigma(1, 1)).toBeCloseTo(Math.SQRT2);
});

it.each([[0, -2.4], [1, -1.7]])('recovers the truncated differential MF at e=%s', (e, gamma) => {
  const s = spectrum(e!, Infinity);
  const density = (m: number) => (above(s, m) - above(s, m * 2)) / m;
  expect(Math.log2(density(2e5) / density(1e5))).toBeCloseTo(gamma!, 1);
});
