import { expect, it } from 'vitest';
import type { FlightFrames } from '../../../../../../src/core/physics/frames/flight';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { worldFor } from '../../../../../../src/engine/run/fields/near';
import type { Jobs } from '../../../../../../src/engine/run/jobs/queue';
import { cellsRound } from '../../../../../../src/engine/run/things/place';
import { groundOf } from '../../../../../../src/engine/simulate/surface/frame';
import { nearGrounds } from '../../../../../../src/engine/simulate/surface/level/near-grounds';
import type { BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { recordedPlace } from '../../../../../../src/makers/land/local-ground/kept';
import { herb } from '../../../../../../src/kinds/life/herb/world';
import { hangingRock } from '../../../../../../src/kinds/land/hanging-rock/world';
import { LAND_VIEWS, landScene } from '../../../../../../src/kinds/land/planet/land/views';

it('has the plants at the feet in reach while the globe about a place is not held', () => {
  const { at, eye } = recordedPlace('l-rainforest'), R = 6.4e6, away = Math.hypot(...at);
  const land = { seed: 11, gravity: 9.6, oldestGyr: 3.85, place: { maker: 'l-rainforest' as const, at: at.map(x => x / away) as Vector3, heading: 0 } };
  const { lie, level } = worldFor(land, R).placed!, scene = { frame: { id: 'system' }, spheres: [{ id: 'b', radiusM: R, albedo: 0.2, land }] } as unknown as BodyScene;
  const eyeM = lie.mid.map(x => x * (R + level + eye[2])) as [number, number, number], frame = groundOf(scene, 'b');
  const { grounds: [ground] } = nearGrounds(scene, { time: 0n, in: id => id === frame ? { eye: eyeM, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], metres: 1 } : null },
    { solid: [] } as unknown as FlightFrames, [herb], { herb: { amount: 1 } }, () => ({ know() {} }) as unknown as Jobs);
  expect(Math.abs(ground!.highM! - level)).toBeLessThan(10);
  expect(cellsRound(ground!, 4, 9).length).toBeGreaterThan(10);
});

it('has the columns of a coast in reach, whose ground its maker lifts over the sea', () => {
  const scene = landScene(LAND_VIEWS.find(({ id }) => id === 'kind-column-coast')!), world = scene.spheres.find(({ id }) => id === 'world')!, frame = groundOf(scene, 'world');
  const eye = scene.look!.eye.map((x, i) => x - world.position[i]!) as [number, number, number];
  const near = (bodies: BodyScene) => nearGrounds(bodies, { time: 0n, in: id => id === frame ? { eye, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], metres: 1 } : null },
    { solid: [] } as unknown as FlightFrames, [hangingRock], { 'hanging-rock': {} } as never, () => ({ know() {} }) as unknown as Jobs).grounds[0]!;
  const { cellM, reachM } = hangingRock.place!.layers[1]!;
  expect(near(scene).highM!).toBeGreaterThan(55);
  expect(cellsRound(near(scene), cellM, reachM).length).toBeGreaterThan(20);
});
