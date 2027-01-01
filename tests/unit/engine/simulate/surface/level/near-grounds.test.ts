import { expect, it } from 'vitest';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { worldFor } from '../../../../../../src/engine/run/fields/near';
import type { Jobs } from '../../../../../../src/engine/run/jobs/queue';
import { cellsRound } from '../../../../../../src/engine/run/things/place';
import { groundOf } from '../../../../../../src/engine/simulate/surface/frame';
import { nearGrounds } from '../../../../../../src/engine/simulate/surface/level/near-grounds';
import { recordedPlace } from '../../../../../../src/makers/land/local-ground/kept';
import { herb } from '../../../../../../src/kinds/life/herb/world';
import type { AnyKind } from '../../../../../../src/engine/run/things/kind';
import { twoSuns, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { holdPage } from '../../../../../../src/makers/land/planet-sites/land/ground/held';

it('has the plants at the feet in reach while the globe about a place is not held', () => {
  const { at, eye } = recordedPlace('l-rainforest'), R = 6.4e6, away = Math.hypot(...at);
  const land = { seed: 11, gravity: 9.6, oldestGyr: 3.85, place: { maker: 'l-rainforest' as const, at: at.map(x => x / away) as Vector3, heading: 0 } };
  const { lie, level } = worldFor(land, R).placed!;
  const scene: BodyScene = { frame: twoSuns().frame, detailed: 1, time: 0n, spheres: [{ id: 'b', position: [0, 0, 0], radiusM: R, temperatureK: 0, albedo: 0.2, gravity: 9.6, land }] };
  const eyeM = lie.mid.map(x => x * (R + level + eye[2])) as [number, number, number], frame = groundOf(scene, 'b');
  const { grounds: [ground] } = nearGrounds(scene, { time: 0n, in: id => id === frame ? { eye: eyeM, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], metres: 1 } : null },
    [herb], { herb: { amount: 1 } }, () => ({ know() {} }) as unknown as Jobs);
  expect(Math.abs(ground!.highM! - level)).toBeLessThan(10);
  expect(cellsRound(ground!, 4, 9).length).toBeGreaterThan(10);
});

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
