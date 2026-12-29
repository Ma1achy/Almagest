import { expect, it } from 'vitest';
import { CELLS, direction, faceOf, finestLevel, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import { makeSystem } from '../../../../../../../src/universe/systems/make';
import { livingPlanet } from '../../../../../../../src/makers/land/planet-sites/living/of-body';
import { VENT_ROW } from '../../../../../../../src/makers/land/planet-sites/living/crust';
import { globeOf, livingSheet } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { broadGroundM } from '../../../../../../../src/kinds/land/planet/living/ground/broad';

it('reports the same elevations as ground patches at every volcanic vent on A3', () => {
  const system = makeSystem({ seed: 24, mass: 1, age: 4.5, metals: 0 });
  const body = system.bodies.find(b => b.id === 'A3')!;
  const planet = livingPlanet(system, body), radiusM = body.radius;
  const globe = globeOf(planet, radiusM), vents = globe.crust!.vents;
  expect(vents.length).toBeGreaterThan(0);
  const level = 9, n = CELLS / 2 * 2 ** level;
  let worstM = 0;
  for (let i = 0; i < vents.length; i += VENT_ROW) {
    const { face, u, v } = faceOf([vents[i]!, vents[i + 1]!, vents[i + 2]!]);
    const x = Math.round((1 + u) * n), y = Math.round((1 + v) * n);
    const d = direction(face, nodeAt(level, x), nodeAt(level, y));
    const page = livingSheet({ planet, radiusM, globe }, face, level, x - 1, y - 1, 3, 3);
    worstM = Math.max(worstM, Math.abs(page.h[4]! - broadGroundM(planet, globe, d)));
  }
  expect(worstM).toBeLessThan(1e-6);
});


it('follows a seeded channel from orbit to the last ground level', () => {
  const system = makeSystem({ seed: 24, mass: 1, age: 4.5, metals: 0 });
  const body = system.bodies.find(b => b.id === 'A3')!;
  const planet = livingPlanet(system, body), radiusM = body.radius;
  const globe = globeOf(planet, radiusM);
  // source: seed 24 A3 river reach 11104, wet level 11 node with a cut of 151.66 m
  const face = 1, x = 40360, y = 63496;
  const d = direction(face, nodeAt(11, x), nodeAt(11, y));
  for (let level = 0; level <= finestLevel(radiusM); level++) {
    const step = 2 ** (level - 11);
    const page = livingSheet({ planet, radiusM, globe }, face, level, x * step - 1, y * step - 1, 3, 3);
    expect(broadGroundM(planet, globe, d, level)).toBeCloseTo(page.h[4]!, 6);
    if (level >= 11) {
      expect(page.incisionM[4]!, 'cut at level ' + level).toBeGreaterThan(0);
      expect(page.flowM3S[4]!, 'discharge at level ' + level).toBeGreaterThan(0);
      expect(page.water[4]!, 'water at level ' + level).toBeGreaterThan(0);
    }
  }
});
