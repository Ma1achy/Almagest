import { expect, it } from 'vitest';
import { unit } from '../../../../../../src/core/math/vec';
import { patchOf } from '../../../../../../src/kinds/land/planet/land/ground/ask';
import { groundFootprint } from '../../../../../../src/kinds/land/planet/land/ground/footprint';
import { groundPart } from '../../../../../../src/universe/address/place-key';

const radiusM = 6e6, CELL_M = 512, STEP = 1e-5;

it('finds the same squares around a place whatever was asked before, and measures each square once', () => {
  const at = (k: number) => unit([1, 0.3 + STEP * k, 0.2]), first = groundFootprint(radiusM, at(0), CELL_M, CELL_M);
  for (let k = 1; k < 200; k++) groundFootprint(radiusM, at(k), CELL_M, CELL_M);
  const again = groundFootprint(radiusM, at(0), CELL_M, CELL_M);
  expect(first.length).toBeGreaterThan(1);
  expect(again.map(cell => cell.key)).toEqual(first.map(cell => cell.key));
  again.forEach((cell, n) => {
    const { face, level, i, j } = cell.tile;
    expect(cell).toBe(first[n]);
    expect(cell.key).toBe(groundPart(cell.tile));
    expect({ mid: cell.dir, reach: cell.reachM }).toEqual(patchOf(radiusM, face, level, i, j));
  });
});
