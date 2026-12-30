import { expect, it, vi } from 'vitest';
import { fresnel } from '../../../../../src/core/physics/light/fresnel.twin';
import { roughInterfaceReflectance } from '../../../../../src/core/physics/light/within/rough-interface';
import { cellAlbedo } from '../../../../../src/makers/land/climate/solve/albedo';
import { oceanInterfaceReflectance, oceanReflectance } from '../../../../../src/makers/land/climate/solve/ocean';
import { makeState } from '../../../../../src/makers/land/climate/solve/state';
import { makeSea, WATER, waterOptics } from '../../../../../src/makers/land/surfaces/sea';
import { CLIMATES } from './worlds';

it('computes sea slopes and water optics without host transcendental functions', () => {
  const exp = vi.spyOn(Math, 'exp'), log = vi.spyOn(Math, 'log');
  try {
    expect(makeSea(12, WATER).mss).toBeGreaterThan(0);
    expect(waterOptics(.55, 0).a).toBeGreaterThan(0);
    expect(waterOptics(.55, .2).bb).toBeGreaterThan(0);
    expect(exp).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  } finally {
    exp.mockRestore();
    log.mockRestore();
  }
});

it('recovers flat-water Fresnel, and the rough-slope lookup converges to the full integral', () => {
  // source: Fresnel equations at normal incidence, R = ((n - 1) / (n + 1))².
  expect(oceanInterfaceReflectance(1, 0)).toBeCloseTo(((WATER.n - 1) / (WATER.n + 1)) ** 2, 8);
  expect(oceanInterfaceReflectance(0.125, 0)).toBeCloseTo(fresnel(0.125, WATER.n), 8);
  let worst = 0;
  for (const wind of [1.5, 3.25, 8.75, 16.25, 23.75]) {
    const slope = makeSea(wind, WATER).mss;
    for (const cosine of [0.05, 0.087, 0.169, 0.283, 0.509, 0.812, 0.997]) {
      const exact = roughInterfaceReflectance(cosine, WATER.n, slope, 192, 256);
      const lookup = oceanInterfaceReflectance(cosine, wind);
      worst = Math.max(worst, Math.abs(exact - lookup));
      expect(lookup).toBeGreaterThan(0);
      expect(lookup).toBeLessThan(1);
    }
  }
  if (process.env.CLIMATE_SURVEY === '1') console.log('Largest interface lookup error', worst);
  expect(worst).toBeLessThan(0.006);
});

it('uses the solved ocean wind in climate and limits subsurface returns to incident energy', () => {
  const n = 4;
  const cells = 6 * n * n;
  const state = makeState(CLIMATES.terra, 1, n, new Float32Array(cells), new Float32Array(cells), new Float32Array(cells).fill(1));
  state.t[0]![0] = 300;
  const calm = cellAlbedo(state, 0, 0, 0.125, 0);
  state.wind3[0]![0] = 12;
  expect(cellAlbedo(state, 0, 0, 0.125, 0)).toBeLessThan(calm - 0.1);
  expect(oceanReflectance(0.125, 12, 1)).toBeCloseTo(1, 12);
  expect(oceanReflectance(0.125, 12, 0)).toBe(oceanInterfaceReflectance(0.125, 12));
});
