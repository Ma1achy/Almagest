import { expect, it } from 'vitest';
import { openCatalogue } from '../../../../src/universe/catalogue/index';
import { discTransmission } from '../../../../src/universe/census/attenuation';
import { countBins } from '../../../../src/universe/catalogue/counts';

it('averages the actual column through the disc over inclination and starlight', () => {
  expect(discTransmission(0)).toBe(1);
  for (const depth of [.01, 1, 5, 100]) {
    let light = 0;
    // source: mixed slab integrated over an isotropic disc with gas scale 1.25 times the stellar scale, census/galaxy.ts.
    for (let r = .01; r < 24; r += .02) {
      const column = depth * Math.exp(-r / 1.25);
      for (let k = 0; k < 512; k++) {
        const t = column * 512 / (k + .5);
        light += .02 * r * Math.exp(-r) * -Math.expm1(-t) / t / 512;
      }
    }
    expect(Math.abs(light - discTransmission(depth))).toBeLessThan(.001);
  }
  expect(discTransmission(100)).toBeLessThan(.1);
});

it('counts the local shell in r and measures how seed scatter compares with SDSS and WHT', () => {
  // source: Strauss et al. 2002 in docs/universe-catalogue.md and Metcalfe et al. 2001 Table 9 in docs/history/photoreal-field-population.md.
  const observed = [90, 5100, 12750, 32700];
  const fields = [1,2,3].map(seed => {
    const [bright, , a, b, c] = countBins(.6166, [-Infinity,17.77,21,22,23,24], openCatalogue({seed}));
    return [bright!, a!, b!, c!];
  });
  const outside = observed.flatMap((n, i) => {
    const values = fields.map(f => f[i]!);
    const mean = values.reduce((a,b) => a+b, 0) / values.length;
    const scatter = Math.sqrt(values.reduce((sum,x) => sum + (x-mean)**2, 0) / (values.length-1));
    // source: lower bounds on mean ratios from tools/studies/objects/universe/counts.ts at seeds 1, 2, 3, rounded down.
    expect(mean / n).toBeGreaterThan([.85,.91,.84,.62][i]!);
    return Math.abs(mean - n) > scatter ? [n] : [];
  });
  expect(outside).toEqual([90,5100,12750,32700]);
});
