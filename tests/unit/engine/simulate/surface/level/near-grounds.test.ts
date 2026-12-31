import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';
import type { Jobs } from '../../../../../../src/engine/run/jobs/queue';
import type { AnyKind } from '../../../../../../src/engine/run/things/kind';
import { nearGrounds } from '../../../../../../src/engine/simulate/surface/level/near-grounds';
import { twoSuns, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { holdPage } from '../../../../../../src/makers/land/planet-sites/land/ground/held';

const RADIUS_M = 6.4e6, HEIGHT_M = 62;
const land = { seed: 21, gravity: 9.8, oldestGyr: 3, made: { site: 'kind-column-coast', radiusM: RADIUS_M, gravity: 9.8 } };
const kind = { id: 'columns', place: { layers: [{ cellM: 12, reachM: 45 }] } } as unknown as AnyKind;

function standingAt(way: Vector3, eyeM: number) {
  const { frame } = twoSuns();
  const scene: BodyScene = { frame, detailed: 1, time: 0n, spheres: [{ id: 'world', position: [0, 0, 0], radiusM: RADIUS_M, temperatureK: 0, albedo: .2, gravity: 9.8, land }] };
  const now = { in: () => ({ eye: way.map(x => x * eyeM) as Vector3, metres: 1 }) } as unknown as Parameters<typeof nearGrounds>[1];
  return nearGrounds(scene, now, [kind], { columns: {} } as never, () => ({}) as Jobs).grounds[0]!;
}

it('counts the eye\'s height from the ground that the worker has drawn, not from the sea', () => {
  const eyeM = RADIUS_M + HEIGHT_M + 3;
  expect(standingAt([1, 0, 0], eyeM).highM, 'nothing drawn yet').toBe(0);
  const side = 5, heightM = new Float64Array(side * side).fill(HEIGHT_M);
  for (let face = 0; face < 6; face++) holdPage(land, RADIUS_M, { face, level: 0, i: 0, j: 0 }, { heightM, shares: new Float32Array(side * side * 64), waters: new Float32Array(side * side) });
  expect(standingAt([1, 0, 0], eyeM).highM).toBe(HEIGHT_M);
});
