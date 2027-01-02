import { expect, it } from 'vitest';
import { dot, len, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { parsecM } from '../../../../../src/core/physics/constants';
import { convert, convertVector, positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { daylightIn, withNearLamps, type LampSpace } from '../../../../../src/engine/render/light/near-lamps';
import { groundUnder } from '../../../../../src/engine/render/things/grounds';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import type { Daylight } from '../../../../../src/makers/shared/light/sources/daylight';
import { designNamed, sceneOfDesign } from '../../../../../src/session/worlds/design';
import { SECOND } from '../../../../../src/universe/time/clock';

const scene = sceneOfDesign(designNamed('flight-shuttle')!, 130n * SECOND), known = new Map(systemFrames(scene).known.map(frame => [frame.id, frame]));
const ride = known.get(`${scene.frame.id}/world/booster-left/turned`)!, ground = known.get(`${scene.frame.id}/world/ground`)!;
const SUN: Vector3 = [1.2e11, -4e10, 7e10];
const day: Daylight = { radiusM: 6.371e6, scaleM: 8000, angles: 3, occluders: [{ id: 'sun', positionM: SUN, radiusM: 7e8 }], lamps: [{ disc: { id: 'sun', positionM: SUN, radiusM: 7e8 }, fluxNmgy: [1, 1, 1], air: new Float32Array(28) }] };

it('lights a body in flight by the day of the world under it, on its own axes', () => {
  expect(groundUnder(ride, known)).toBe(ground);
  expect(groundUnder(ground, known)).toBe(ground);
  expect(groundUnder(scene.frame, known)).toBeUndefined();
  const own = daylightIn(day, ground, ride), heightM = len(own.centreM) - day.radiusM;
  expect(heightM).toBeGreaterThan(4e4);
  expect(heightM).toBeLessThan(7e4);
  const sun = unit(convertVector(SUN, ground, ride) as Vector3);
  expect(dot(unit(own.lamps[0]!.disc.positionM as Vector3), sun)).toBeCloseTo(1, 9);
  expect(len(own.occluders[0]!.positionM as Vector3)).toBeCloseTo(len(SUN), -3);
});

it('counts the height of a craft from the sea level under it on a flattened world, in the turned frame of the craft', () => {
  // source: WGS 84, the half axes of the Earth
  const axes: Vector3 = [6378137, 6378137, 6356752.314], ball = axes.map(x => day.radiusM / x) as Vector3, unitM = ground.unitPc * parsecM;
  for (const atM of [[0, 0, 0], [3, -40, 12]] as Vector3[]) {
    const own = daylightIn(day, ground, ride, atM, ball), at = convert(positionAt(ride, atM.map(x => x / (ride.unitPc * parsecM)) as Vector3), ground).offset.map(x => x * unitM) as Vector3;
    const levelM = 1 / Math.hypot(...unit(at).map((x, k) => x / axes[k]!)), inOwn = len(sub(atM, own.centreM));
    expect(Math.abs(levelM - day.radiusM)).toBeGreaterThan(1000);
    expect(inOwn - own.radiusM).toBeCloseTo(len(at) - levelM, 1);
    expect(own.occluders[0]!.radiusM).toBe(day.occluders[0]!.radiusM);
  }
  expect(daylightIn(day, ground, ground, [0, 0, 0], ball).radiusM).toBe(day.radiusM);
});

it('lets a flame light what is near by the square of its distance, in each frame', () => {
  const unitM = ride.unitPc * parsecM, lamp = { positionM: [0, 0, -30] as Vector3, radiusM: 2, nmgyAt1M: [900, 400, 100] as Vector3 }, spaces = [{ frame: ride, cell: [0, 0, 0], nearLamps: [lamp] } as unknown as LampSpace];
  for (const frame of [ride, known.get(`${scene.frame.id}/world/orbiter/turned`)!]) {
    const { centreM, lamps } = withNearLamps(daylightIn(day, ground, frame), frame, spaces), flame = lamps[1]!;
    expect(lamps).toHaveLength(2);
    const at = convert(positionAt(ride, [0, 0, 10 / unitM]), frame).offset.map(x => x * unitM) as Vector3, toLamp = sub(flame.disc.positionM as Vector3, sub(at, centreM));
    expect(len(toLamp)).toBeCloseTo(40, 1);
    const wm2 = flame.fluxNmgy.map(x => x * len(flame.disc.positionM as Vector3) ** 2 / len(toLamp) ** 2);
    expect(wm2[0]).toBeCloseTo(900 / 1600, 2);
    expect(flame.air).toHaveLength(28);
  }
});
