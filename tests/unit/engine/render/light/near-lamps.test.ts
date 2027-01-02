import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import phase from '../../../../../src/engine/render/shaders/phase.wgsl?raw';
import shaft from '../../../../../src/engine/render/matter/surface/shaft.wgsl?raw';
import { packSunlight, type LitGround } from '../../../../../src/engine/render/matter/surface/sunlight';
import { dot, len, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { parsecM } from '../../../../../src/core/physics/constants';
import { convert, convertVector, positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { daylightIn, withNearLamps, type LampSpace } from '../../../../../src/engine/render/light/near-lamps';
import { groundUnder } from '../../../../../src/engine/render/things/grounds';
import { systemFrames } from '../../../../../src/engine/simulate/worlds/scene';
import type { Daylight } from '../../../../../src/makers/shared/light/sources/daylight';
import { designNamed } from '../../../../../src/session/worlds/design';
import { sceneOfDesign } from '../../../../../src/session/worlds/design/scene';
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

// source: the half axes of the Earth, WGS 84, and of a moon drawn out by its world
it.runIf(able).each([['flattened by its spin', [6378137, 6378137, 6356752.314]], ['drawn out by a tide', [6.55e6, 6.35e6, 6.217e6]]] as [string, Vector3][])('counts the height of a craft from the sea level under it on a world %s, in the turned frame of the craft', (_, axes) => {
  const ball = axes.map(x => day.radiusM / x) as Vector3, unitM = ground.unitPc * parsecM;
  const own = daylightIn(day, ground, ride, ball), group: LitGround = { batch: { address: '', frame: 0, names: [], firstPage: 0, pages: 0, vertices: 0, ranges: [] }, index: 0, age: 0, rows: [], sky: own };
  const light = packSunlight([group], 1, { exposure: 1 }, Object.assign(() => 0, { inspect() {} }));
  const code = `@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read> ways: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> answer: array<vec4f>;
${phase}${shaft}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let way = ways[id.x].xyz; answer[id.x] = vec4f(levelUp(atmosphere(0u), way), figureRiseM(atmosphere(0u), way)); }`;
  const places: Vector3[] = [[0, 0, 0], [3, -40, 12], [4e6, 0, 0], [0, 5e6, -7e6]], fromMiddle = places.map(atM => sub(atM, own.centreM));
  const shown = runNative(code, [light, new Float32Array(fromMiddle.flatMap(v => [...unit(v), 0])), new Float32Array(4 * places.length)], places.length);
  places.forEach((atM, i) => {
    const at = convert(positionAt(ride, atM.map(x => x / (ride.unitPc * parsecM)) as Vector3), ground).offset.map(x => x * unitM) as Vector3;
    const levelM = 1 / Math.hypot(...unit(at).map((x, k) => x / axes[k]!)), up = convertVector(unit(at.map((x, k) => x / axes[k]! ** 2) as Vector3), ground, ride) as Vector3;
    if (i < 2) expect(Math.abs(levelM - day.radiusM)).toBeGreaterThan(1000);
    expect(Math.abs(len(fromMiddle[i]!) - own.radiusM - shown[4 * i + 3]! - (len(at) - levelM))).toBeLessThan(0.1);
    expect(len(sub([shown[4 * i]!, shown[4 * i + 1]!, shown[4 * i + 2]!], up))).toBeLessThan(1e-6);
  });
  expect(own.occluders[0]!.radiusM).toBe(day.occluders[0]!.radiusM);
  expect(daylightIn(day, ground, ground, ball).swell![0]).toBeCloseTo(ball[0] - 1, 12);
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
