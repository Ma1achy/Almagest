import { expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import { shareOfRain, warmerBySlope } from '../../../../../src/core/physics/matter/weather/hill-climate';
import { CLIMATE_SIDE, finerClimate, globe, rainAt, readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { crustCause } from '../../../../../src/makers/land/planet-sites/living/crust';
import { fieldNode, livingPlaces } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';

const R = 6.2e6, P = { ...WORLDS.wet, tectonics: crustCause(WORLDS.wet) }, g = globe(P, R);

it('shares the rain of a square of the solved map out over its hills and makes none', () => {
  let most = 0, solved = 0, fine = 0;
  const SIDE = 12;
  for (let n = 0; n < 60; n++) {
    const face = n % 6, i = (n * 17) % CLIMATE_SIDE, j = (n * 29) % CLIMATE_SIDE;
    let map = 0, here = 0;
    for (let a = 0; a < SIDE; a++) for (let b = 0; b < SIDE; b++) {
      const d = direction(face, 2 * (i + (a + 0.5) / SIDE) / CLIMATE_SIDE - 1, 2 * (j + (b + 0.5) / SIDE) / CLIMATE_SIDE - 1);
      const rain = rainAt(g, d), flat = readAt(g.rain, CLIMATE_SIDE, d);
      map += flat; here += rain;
      if (flat > 0.05) most = Math.max(most, Math.abs(rain / flat - 1));
    }
    solved += map; fine += here;
  }
  expect(Math.abs(fine / solved - 1)).toBeLessThan(0.05);
  expect(most, 'hills do change it').toBeGreaterThan(0.1);
}, 120000);

it('tells every reader the same rain at a place, from every level', () => {
  const living = { planet: P, radiusM: R, globe: g };
  for (const [level, x, y] of [[2, 40, 88], [4, 160, 352], [7, 1280, 2816]] as const) {
    const wide = 32 * 2 ** level, d = direction(1, x / wide - 1, y / wide - 1), rain = finerClimate(g, d).annualRainMYr;
    expect(fieldNode(living, 1, level, x, y)[4]).toBe(rain);
    const { sheet, fill } = livingPlaces(living, 1, level, x, y, 1, 1);
    fill(0);
    expect(sheet.rain[0]).toBeCloseTo(rain, 5);
  }
}, 120000);

it('gives more rain where the wind climbs, and warms the slope that faces the sun', () => {
  expect(shareOfRain(300, 0)).toBeGreaterThan(1.3);
  expect(shareOfRain(-300, 0)).toBeLessThan(0.75);
  expect(warmerBySlope(1361, 0.9, 0.7, 101325)).toBeGreaterThan(1);
  expect(warmerBySlope(1361, 0.7, 0.7, 101325)).toBe(0);
});
