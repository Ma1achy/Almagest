import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { REACH } from '../../../../../src/makers/land/terrain/craters-law';
import { stampDetailed, type CraterGround } from '../../../../../src/makers/land/terrain/craters-stamp';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { surfaceToday } from '../../../../../src/session/star-systems/surface';
import { laidSystem } from '../../../../../src/universe/systems/laid';

it('ends a filled basin at the height of the ground round it, with no step where its reach ends', () => {
  const sol = laidSystem('sol'), { land, radiusM } = surfaceToday(sol, sol.bodies.find(({ name }) => name === 'Mars')!), filled = world(land!, radiusM).basins.filter(({ fill }) => fill > 0);
  expect(filled.length).toBeGreaterThan(0);
  for (const basin of filled) {
    const ground: CraterGround = { h: 0, n1: 1, fresh: 0, rubble: 0, cover: [] }, d = .9999 * REACH * basin.R, along: Vector3 = [d, 0, 0];
    stampDetailed(basin, d, along, 5000, ground, 1);
    expect(Math.abs(ground.h), `${Math.round(basin.R / 500)} km wide, ${Math.round(basin.depth)} m deep`).toBeLessThan(2);
  }
});
