import { expect, it } from 'vitest';
import { direction, nodeAt, texelM } from '../../../../../../src/core/math/geometry/cube';
import { laidSystem } from '../../../../../../src/universe/systems/laid';
import { surfaceOf } from '../../../../../../src/session/deep-field/dated-surface';
import { watersWorldOf } from '../../../../../../src/kinds/land/planet/living/sea/waters-of';
import { basinsOf } from '../../../../../../src/makers/land/planet-sites/living/basins';
import { basinAt, netOf, nodesOf } from '../../../../../../src/makers/land/planet-sites/living/net';
import { globeOf, livingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';

it('lets a basin reach across an unlabelled corner without averaging neighbouring lake levels', () => {
  const at = new Uint16Array(nodesOf(2));
  at[4] = 7;
  expect(basinAt(at, 2, direction(0, 0.8, 0.8))).toBe(7);
  expect(basinAt(at, 2, direction(0, 1, 1))).toBe(0);
  at[8] = 3;
  expect(basinAt(at, 2, direction(0, 0.8, 0.8))).toBe(3);
  expect(basinAt(at, 2, direction(0, 0.2, 0.2))).toBe(7);
});

it('keeps one water level over the deep notch in the basin and reports the submerged bed to the water maker', () => {
  const sol = laidSystem('sol');
  const { land, radiusM } = surfaceOf(sol, sol.bodies.find(body => body.name === 'Earth')!, 0n);
  const planet = land!.planet!, globe = globeOf(planet, radiusM), earth = { planet, radiusM, globe };
  const level = 6, x = 2912, y = 2058;
  const sheet = livingSheet(earth, 0, level, x, y, 1, 2);
  expect(sheet.water[0]).toBeGreaterThan(0.5);
  expect(sheet.water[1]).toBeGreaterThan(0.5);
  expect(sheet.h[0]).toBe(sheet.h[1]);
  const waters = watersWorldOf(earth), d = direction(0, nodeAt(level, x), nodeAt(level, y + 1));
  expect(waters.closedBasinAt!(d)!.levelM).toBe(sheet.h[1]);
  expect(waters.bedHeightM(d, texelM(radiusM, level))).toBeLessThan(sheet.h[1]!);
});

it('keeps the ocean connection from the crust even when the drainage grid misses a strait', () => {
  const side = 4, net = netOf(side), heights = new Float32Array(nodesOf(side)).fill(10);
  heights[6] = heights[7] = heights[18] = -10;
  const shut = new Uint8Array(heights.length);
  expect(basinsOf(heights, shut, side, undefined, net).low).toEqual([]);
  shut[18] = 1;
  expect(basinsOf(heights, shut, side, undefined, net).low).toEqual([[18]]);
});
