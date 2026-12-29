import { positionAt } from '../../../../../src/core/physics/frames/coordinates';
import { direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { bandsOf } from '../../../../../src/makers/shared/sound/wave/bands';
import type { Ears, Source } from '../../../../../src/engine/sound/room/faces';
import type { GasPlace } from '../../../../../src/engine/sound/medium/index';
import { standingFrame } from '../../../../../src/engine/sound/room/index';
import type { Surface } from '../../../../../src/engine/sound/room/surface';
import { worldFromSpace, type SoundWorld, type SpaceSoundOptions } from '../../../../../src/engine/sound/world';
import type { Relief } from '../../../../../src/engine/simulate/solid/ground/triangles';
import type { Box } from '../../../../../src/engine/simulate/solid/geometry/shapes';
import { Space, group, type Contents } from '../../../../../src/engine/simulate/solid/space';
import type { Vector3 } from '../../../../../src/engine/simulate/solid/geometry/vec';

export const R = 6e6, frame = standingFrame('test'), AIR: Omit<GasPlace, 'up'> = { pressurePa: 101325, temperatureK: 293.15, molarKg: 0.02896 };
export const box = (what: string, c: Vector3, half: Vector3): Box => ({ form: 'box', what, c: [c[0], c[1], c[2] + R], half, turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] });
export function plain(what: string, height: (x: number, y: number) => number = () => 0, more: Partial<Relief> = {}): Relief {
  return { radiusM: R, most: 60, least: -20, cellM: 1, block: 4, top: () => 60, matter: () => ({ what, hold: 0.9, slide: 0.6 }), ...more,
    heights: (face, level, x0, y0, n) => { const out = new Float64Array((n + 1) ** 2); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const d = direction(face, nodeAt(level, x0 + i), nodeAt(level, y0 + j)); out[j * (n + 1) + i] = height(d[0] * R, d[1] * R); } return out; } };
}
export const worldOf = (contents: Partial<Contents>, options: SpaceSoundOptions = {}): SoundWorld => worldFromSpace(new Space({ relief: plain('basalt'), ...contents }), frame, { air: AIR, ...options });
export const boxes = (...shapes: Box[]) => [group('shapes', shapes)];
export const source = (x: number, y: number, z: number, address = 'one', reach = 1e4): Source => ({ address, kind: 'voices', place: positionAt(frame, [x, y, z + R]), velocity: [0, 0, 0], reach, power: bandsOf(() => 1), make: { law: 'animal-call', numbers: {}, seed: 1 } });
export const ears = (x: number, y: number, z: number): Ears => ({ place: positionAt(frame, [x, y, z + R]), velocity: [0, 0, 0], facing: { forward: [1, 0, 0], up: [0, 0, 1] }, body: { headRadiusM: 0.0875, earDistanceM: 0.175 } });
export const swallowing = (swallows: number, reliefM = 0): Surface => ({ densityKgM3: 2500, soundMps: 5000, reliefM, hurst: 0.5, swallows });
export function closed([lx, ly, lz]: Vector3, wall: Surface): SoundWorld {
  const t = 0.5, z = 200, w = (c: Vector3, half: Vector3) => box('wall', c, half), X = lx / 2, Y = ly / 2, Z = lz / 2;
  const world = worldOf({ groups: boxes(w([-X - t, 0, z], [t, Y + 1, Z + 1]), w([X + t, 0, z], [t, Y + 1, Z + 1]), w([0, -Y - t, z], [X + 1, t, Z + 1]), w([0, Y + t, z], [X + 1, t, Z + 1]), w([0, 0, z - Z - t], [X + 1, Y + 1, t]), w([0, 0, z + Z + t], [X + 1, Y + 1, t])) }, { materials: { wall } });
  return { ...world, medium: p => { const m = world.medium(p); return m && { ...m, lossPerM: bandsOf(() => 0) }; } };
}
