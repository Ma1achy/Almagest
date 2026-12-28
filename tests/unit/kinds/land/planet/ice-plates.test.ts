import { expect, it } from 'vitest';
import { CELLS, faceOf, nodeAt, direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import type { Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { sheet, world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';

const radiusM = 451732;
const land = { seed: 55751, gravity: .2336, oldestGyr: 1.951, made: { grown: 'ice', radiusM, gravity: .2336, age: 1.951, star: { T: 3943, flux: 1232, radius: .009482 } } } as unknown as Land;
const BROKEN: Vector3 = [-.7893467589079349, .3967180735185811, -.468557855920957];
const LEVEL = 22, STEP_M = radiusM * Math.PI / 2 / 2 ** LEVEL / CELLS;

it('gives broken ice one height at one place: steps of millimetres on a plate are no cliffs', () => {
  const { face, u, v } = faceOf(BROKEN), n = 2 ** LEVEL, i = Math.floor((u + 1) / 2 * n), j = Math.floor((v + 1) / 2 * n), side = CELLS + 1;
  expect(direction(face, nodeAt(LEVEL, i * CELLS), nodeAt(LEVEL, j * CELLS))[0]).toBeCloseTo(BROKEN[0], 5);
  const { h } = sheet(world(land, radiusM), face, LEVEL, i * CELLS, j * CELLS, side, side);
  let steepest = 0;
  for (let y = 0; y < side; y++) for (let x = 1; x < side; x++) steepest = Math.max(steepest, Math.abs(h[y * side + x]! - h[y * side + x - 1]!));
  expect(STEP_M).toBeLessThan(.004);
  expect(steepest).toBeLessThan(.05);
});
