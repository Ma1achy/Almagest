import { expect, it } from 'vitest';
import { add, len, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { hems, openSidesOf } from '../../../../../src/engine/render/waters/hems';
import type { WaterTile } from '../../../../../src/engine/render/waters/tile';

const pointsM = Array.from({ length: 25 }, (_, n): Vector3 => [n % 5, Math.floor(n / 5), 1000]);
const tile = (dry: readonly number[] = []) => ({ corners: pointsM.map((_, n) => ({ clearanceM: dry.includes(n) ? -1 : 3 })) }) as unknown as WaterTile;

it('hangs a hem only where no tile of the same size meets the side', () => {
  const name = { face: 2, level: 9, i: 40, j: 7 };
  expect(openSidesOf(name, () => true)).toBe(0);
  expect(openSidesOf(name, ({ i }) => i !== 41)).toBe(2);
});

it('hangs it under the wet edge, and leaves the shore alone', () => {
  const found: Vector3[][] = [], made = (at: number) => ({ pointM: pointsM[at]! }), under = ({ pointM }: { pointM: Vector3 }, deepM: number) => ({ pointM: add(pointM, scale(unit(pointM), -deepM)) });
  hems(tile(), pointsM, 2, made, under, (...faces) => found.push(faces.map(({ pointM }) => pointM)));
  expect(found).toHaveLength(8);
  for (const face of found) for (const point of face) expect(point[0]).toBeCloseTo(4, 2);
  expect(Math.min(...found.flat().map(len))).toBeLessThan(1000);
  found.length = 0;
  hems(tile([14]), pointsM, 2, made, under, (...faces) => found.push(faces.map(({ pointM }) => pointM)));
  expect(found).toHaveLength(4);
});
