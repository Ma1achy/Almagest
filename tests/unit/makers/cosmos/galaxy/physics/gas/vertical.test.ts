import { expect, it } from 'vitest';
import { PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { galaxyInput } from '../../../../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { GalaxyPotential } from '../../../../../../../src/makers/cosmos/galaxy/physics/potential';
import { G } from '../../../../../../../src/core/physics/dynamics/units';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { layer, solveVertical, verticalAt } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/vertical';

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

// Marasco+2017 (arXiv:1707.00743): outside the central depression and
// inside the solar circle the Milky Way's molecular layer has a "fairly
// constant" HWHM of 64 +- 12 pc (HI 202 +- 28 pc).
it('matches the measured Milky Way molecular and atomic layer thickness', () => {
  const m = new GalaxyPotential(galaxyInput(findScenario('milky_way')!.params, true)), g = m.profiles!;
  const t = solveVertical(m, g);
  const radii = [3, 4, 5, 6, 7, 8];
  const mean = (k: 'H2' | 'HI') => radii.reduce((s, r) => s + verticalAt(t, r)[k].hwhm, 0) / radii.length;
  expect(Math.abs(mean('H2') - 64)).toBeLessThanOrEqual(12);
  expect(Math.abs(mean('HI') - 202)).toBeLessThanOrEqual(2 * 28);
});
