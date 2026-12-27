import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../src/makers/galaxy/presets/galaxies';
import { buildGalaxyStructureContext, smoothstep01 } from '../../../../../../src/makers/galaxy/subsystems/galaxy-field';
import { galaxyInput } from '../../../../../../src/makers/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../../../../../src/makers/galaxy/physics/potential';
import { AnalyticDiscGas } from '../../../../../../src/makers/galaxy/physics/gas/field';
import { above, boundFraction, cloudCatalogue, cloudSigma, spectrum } from '../../../../../../src/makers/galaxy/physics/gas/clouds';

it('retains each resolved rank and location as the cloud pool grows', () => {
  const p = PRESETS.spiral;
  const m = new GalaxyPotential(galaxyInput(p, true));
  const field = new AnalyticDiscGas(m, m.profiles!, buildGalaxyStructureContext(p));
  const a = cloudCatalogue(field, 512, p.seed);
  expect(a.length).toBe(512);
  expect(a).toEqual(cloudCatalogue(field, 1024, p.seed).slice(0, 512));
  // Ranks are ordered by cumulative abundance. Raw masses can cross
  // when adjacent ranks belong to different environments.
  for (const [i, c] of a.entries()) {
    const law = spectrum(smoothstep01(.35, .95, c.ridge), Infinity);
    expect(c.sigmaV).toBeGreaterThan(0);
    expect(above(law, c.mass) * field.tables.mH2 * boundFraction(c.sigma, c.ridge)).toBeCloseTo(i + .5, 7);
    expect(c.upper).toBe(law.upper);
  }
  expect(cloudSigma(2, 1) / cloudSigma(1, 1)).toBeCloseTo(Math.SQRT2);
});

it.each([[0, -2.4], [1, -1.7]])('recovers the truncated differential MF at e=%s', (e, gamma) => {
  const s = spectrum(e!, Infinity);
  const density = (m: number) => (above(s, m) - above(s, m * 2)) / m;
  expect(Math.log2(density(2e5) / density(1e5))).toBeCloseTo(gamma!, 1);
});
