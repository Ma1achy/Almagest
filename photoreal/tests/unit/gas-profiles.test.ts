import { expect, it } from 'vitest';
import { PRESETS } from '../../src/photometric/generated/config';
import { galaxyInput } from '../../src/photometric/physics/galaxy-model';
import { GalaxyPotential } from '../../src/photometric/physics/potential';
import { params } from '../../src/photometric/physics/data/params';
import { TAU_PER_SIGMA, KAPPA_D } from '../../src/photometric/physics/gas/metallicity';

it('anchors extinction per total column independently of the adopted dust mass', () => {
  expect(params.nh * params.avPerH / (2.5 * Math.LOG10E)).toBeCloseTo(TAU_PER_SIGMA, 4);
  expect(KAPPA_D).toBeCloseTo(7.30, 2);
});

it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('checks M14 for $seed', p => {
  const g = new GalaxyPotential(galaxyInput(p, true)).profiles!;
  const ratio = g.rHI / g.r25;
  const residual = Math.log10((g.rb + g.hOut * Math.log(g.hi0 / params.helium)) / g.rWang);
  console.log({ ratio, residual, hi: g.hi0, clamped: g.hiProfileClamped, sizePass: ratio >= 1.2 && ratio <= 2.2 });
  expect(ratio).toBeGreaterThanOrEqual(1.2);
  expect(ratio).toBeLessThanOrEqual(2.2);
  expect(g.hi0).toBeLessThanOrEqual(12 + 1e-10);
  expect(Math.abs(residual)).toBeLessThanOrEqual(.1);
  // An exponential of .9 Rd beyond the reach of the bar, which sweeps the gas inside.
  const out = 2.5 * g.rd;
  expect(Math.log(g.sigmaH2(out) / g.sigmaH2(out + .9 * g.rd))).toBeCloseTo(1, 1);
  for (const phase of ['HI', 'H2'] as const) {
    let sum = 0;
    const dr = Math.max(g.rHI, g.rd) / 10000;
    for (let i = 0; i < 250000; ++i) {
      const r = dr * (i + .5);
      sum += 2e6 * Math.PI * r * dr * (phase === 'HI' ? g.sigmaHI(r) : g.sigmaH2(r));
    }
    expect(Math.abs(sum / g.outside(phase, 0) - 1)).toBeLessThan(5e-6);
  }
});

it.each([PRESETS.spiral, PRESETS.edge_on, PRESETS.barred])('fits total gas across 0.2–2 R25 for $seed', p => {
  const g = new GalaxyPotential(galaxyInput(p, true)).profiles!;
  // The common profile holds outside a bar, which has emptied the gas inside its length.
  const points: [number, number][] = [];
  for (let i = 10; i <= 100; i++) {
    const x = i / 50, r = g.r25 * x;
    if (r > (g.swept?.length ?? 0)) points.push([x, Math.log(g.sigmaHI(r) + g.sigmaH2(r))]);
  }
  const mean = points.reduce((a, p) => a + p[0] / points.length, 0);
  let xx = 0, xy = 0;
  for (const [x, y] of points) { xx += (x - mean) ** 2; xy += (x - mean) * y; }
  // .61 +- .09 among galaxies (Bigiel & Blitz 2012 [R]); gas a bar has moved steepens the part outside it to .52.
  expect(-xx / xy).toBeGreaterThanOrEqual(.51);
  expect(-xx / xy).toBeLessThanOrEqual(.67);
});
