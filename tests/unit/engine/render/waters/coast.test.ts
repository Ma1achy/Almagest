import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt, STORE } from '../../../../../src/core/math/geometry/cube';
import { len, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { GROUND_SIDE } from '../../../../../src/engine/render/debug-picture/surface/sphere';
import { clipWet, levelWith } from '../../../../../src/engine/render/waters/shore-clip';
import { waterTile, type WaterTile } from '../../../../../src/engine/render/waters/tile';
import { BOUNDS_WORDS } from '../../../../../src/engine/render/ground/relief';
import type { Waters } from '../../../../../src/makers/land/waters/gives';
import { valueOf } from '../../../names/value';

const R = 3.6e6, ROW = GROUND_SIDE + 1, all = Array.from({ length: ROW * ROW }, (_, n) => n);
const grid = all.map(n => [n % ROW * CELLS / GROUND_SIDE, Math.floor(n / ROW) * CELLS / GROUND_SIDE] as const);
const at = (n: number): Vector3 => unit([1, .01 * (n % ROW), .01 * Math.floor(n / ROW)]);
function coast(inlandM: number, stillM = 0, landM = 500) {
  const wet = (n: number) => n % ROW < 2, tops = all.map(n => scale(at(n), R + (wet(n) ? stillM : landM))), beds = all.map(n => scale(at(n), R + (wet(n) ? stillM - 100 : landM)));
  const tile = { pointsM: tops, groundM: beds, corners: all.map(n => ({ clearanceM: wet(n) ? 100 : -500, reading: { stillLevelM: wet(n) ? stillM : inlandM } })) } as unknown as WaterTile;
  const faces: Vector3[][] = [];
  clipWet<Vector3>(tile, tops, (n, by) => wet(n) ? tops[n]! : levelWith(tops, n, by), (_a, _b, _s, point) => point, (a, b, c) => { faces.push([a, b, c]); });
  return faces;
}

it('lays the sea on at its own level under the land beside it, so that the ground of each pixel makes the coast', () => {
  const faces = coast(0);
  expect(faces).toHaveLength(2 * GROUND_SIDE ** 2);
  for (const face of faces) for (const point of face) expect(len(point)).toBeCloseTo(R, 3);
});

it('lays a lake on under ground higher than it, and ends it at its shore toward ground lower than it', () => {
  const widest = (faces: Vector3[][]) => Math.max(...faces.flat().map(point => point[1] / point[0]));
  expect(widest(coast(0, 400, 500))).toBeCloseTo(.02, 6);
  const cut = widest(coast(0, 400, 300));
  expect(cut).toBeGreaterThan(.01);
  expect(cut).toBeLessThan(.02);
});

it('finds the bay of a page whose corners are all dry by its lowest place', () => {
  const tile = { face: 4, level: 3, i: 2, j: 5 }, relief = new Float32Array(BOUNDS_WORDS + STORE * STORE).fill(200);
  relief[BOUNDS_WORDS + 21 * STORE + 31] = -40;
  const pointsM = grid.map(([x, y]) => scale(direction(4, nodeAt(3, 64 * 2 + x), nodeAt(3, 64 * 5 + y)), R + 200));
  const bay = direction(4, nodeAt(3, 64 * 2 + 30), nodeAt(3, 64 * 5 + 20));
  const waters = { at: ({ direction: way }: { direction: Vector3 }) => ({ ok: true, value: { surfacePresent: len(sub(way, bay)) < 1e-9, surfaceLevelM: 0, stillLevelM: 0, bedHeightM: 0, wave: { oscillationM: 0 } } }) } as unknown as Waters;
  const light = (() => ({ ok: true, value: {} })) as unknown as Parameters<typeof waterTile>[2];
  const wet = valueOf(waterTile({ tile, radiusM: R, pointsM, relief }, waters, light));
  expect(wet.corners).toHaveLength(ROW * ROW + 1);
  expect(wet.corners.at(-1)!.clearanceM).toBeCloseTo(40, 3);
  let faces = 0;
  clipWet<Vector3>(wet, wet.pointsM, (n, by) => levelWith(wet.pointsM, n, by), (_a, _b, _s, point) => point, () => { faces++; });
  expect(faces).toBe(2 * GROUND_SIDE ** 2);
  relief[BOUNDS_WORDS + 21 * STORE + 31] = 10;
  expect(valueOf(waterTile({ tile, radiusM: R, pointsM, relief }, waters, light)).corners).toHaveLength(ROW * ROW);
});
