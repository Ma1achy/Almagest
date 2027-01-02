import { describe, expect, it } from 'vitest';
import { CELLS, direction, faceOf, nodeAt, onFace, texelM } from '../../../../../src/core/math/geometry/cube';
import { shareOfRain, warmerBySlope } from '../../../../../src/core/physics/matter/weather/hill-climate';
import { CLIMATE_SIDE, finerClimate, globe, rainAt, readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { crustCause } from '../../../../../src/makers/land/planet-sites/living/crust';
import { fieldNode, livingPlaces, livingSheet } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { causeLevel, slopeWarmthK } from '../../../../../src/makers/land/planet-sites/living/ground/slope-warmth';
import { steep } from '../../../../../src/makers/land/planet-sites/land/ground/tangent';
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

describe('the warmth that a slope takes from the sun', () => {
  const world = { planet: P, radiusM: R, globe: g }, finest = causeLevel(R);
  const at = (face: number, level: number, x: number, y: number) => {
    const sheet = livingSheet(world, face, level, x - 1, y - 1, 3, 3);
    return slopeWarmthK(world, g, direction(face, nodeAt(level, x), nodeAt(level, y)), sheet, 4, steep(world, face, level, sheet, 1, 1), texelM(R, level));
  };
  const hills: { face: number; x: number; y: number; K: number }[] = [];
  const many = 2 ** finest * CELLS;
  for (let n = 0; hills.length < 60 && n < 4000; n++) {
    const face = n % 6, x = Math.floor(many * (.05 + .9 * (n * .7548776662 % 1))), y = Math.floor(many * (.05 + .9 * (n * .5698402910 % 1)));
    if (livingSheet(world, face, finest, x, y, 1, 1).h[0]! > 50) hills.push({ face, x, y, K: at(face, finest, x, y) });
  }

  it('is one at a place, however fine the page that tells it', () => {
    expect(hills.length).toBe(60);
    for (const { face, x, y, K } of hills) for (const down of [1, 3, 5]) expect(at(face, finest + down, x * 2 ** down, y * 2 ** down), `${face} ${x} ${y}, ${down} finer`).toBeCloseTo(K, 4);
  });

  it('leaves small hills a warm side and a cold one', () => {
    const all = hills.map(({ K }) => K);
    console.log('slope warmth, K', { least: Math.min(...all), most: Math.max(...all), mean: all.reduce((a, b) => a + b) / all.length });
    expect(Math.max(...all)).toBeGreaterThan(.5);
    expect(Math.min(...all)).toBeLessThan(-.5);
  });

  it('is one on an edge of the cube, where two faces take the slope along their own rows', () => {
    const apart: number[] = [];
    for (let n = 1; n < 400; n++) for (const [face, x] of [[0, many], [2, many], [1, 0], [3, 0]] as const) {
      const y = Math.round(many * n / 400), side = nodeAt(finest, x), to = faceOf(onFace(face, side * (1 + 1e-9), nodeAt(finest, y))), cell = (u: number) => Math.round((u + 1) / 2 * many);
      const d = direction(face, side, nodeAt(finest, y)), other = direction(to.face, nodeAt(finest, cell(to.u)), nodeAt(finest, cell(to.v)));
      if (Math.hypot(...d.map((c, k) => c - other[k]!)) > 1e-12 || livingSheet(world, face, finest, x, y, 1, 1).h[0]! < 5) continue;
      apart.push(Math.abs(at(face, finest, x, y) - at(to.face, finest, cell(to.u), cell(to.v))));
    }
    console.log('over the edges of the cube, K', { places: apart.length, most: Math.max(...apart) });
    expect(apart.length).toBeGreaterThan(400);
    expect(Math.max(...apart)).toBeLessThan(1e-9);
  });

  it('is none where a texel is wider than the hills, so the faces of the cube agree', () => {
    for (let n = 4; n < CELLS; n += 4) expect(at(0, 0, n, n)).toBe(0);
  });
});
