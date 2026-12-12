import { expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { galaxyInput } from '../../src/photometric/physics/galaxy-model';
import { GalaxyPotential } from '../../src/photometric/physics/potential';
import { G } from '../../src/photometric/physics/units';
import { layer, solveVertical, verticalAt } from '../../src/photometric/physics/gas/vertical';

it('recovers the pure self-gravitating isothermal sheet', () => {
  const z0 = 100 / (Math.PI * G * 1000 * 20);
  const { HI, iterations } = layer(20, 0, 0, 1, 0, 10, 10);
  expect(Math.abs(HI.hwhm / (z0 * Math.acosh(Math.SQRT2)) - 1)).toBeLessThan(.01);
  expect(Math.abs(HI.mean / (z0 * Math.LN2) - 1)).toBeLessThan(.01);
  expect(iterations).toBeLessThan(30);
});

it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('measures M15 for $seed', p => {
  const m = new GalaxyPotential(galaxyInput(p, true)), g = m.profiles!;
  const t = solveVertical(m, g);
  expect(t.rows.every(r => r.iterations < 30)).toBe(true);
  const at = (u: number) => verticalAt(t, u * g.r25);
  const hi = at(.5).HI.hwhm, h2 = at(.5).H2.hwhm, flare = at(2).HI.hwhm / at(.2).HI.hwhm;
  expect(hi).toBeGreaterThan(h2);
  const times = Array.from({ length: 11 }, () => {
    const start = performance.now();
    solveVertical(m, g);
    return performance.now() - start;
  });
  const ms = times.sort((a, b) => a - b)[5]!;
  console.log({ hi, h2, flare, ms, pass: hi >= 100 && hi <= 250 && flare >= 5 && flare <= 8 && ms < 2 });
});
