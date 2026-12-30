import { expect, it } from 'vitest';
import { runNative, able } from '../../../helpers/native';
import { dot, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { standing } from '../../../../../src/core/physics/frames/stand';
import { facingRows } from '../../../../../src/engine/render/camera/flight/orientation';
import { putInstance } from '../../../../../src/engine/render/crowds/pack';
import { INSTANCE_WORDS } from '../../../../../src/engine/render/crowds/types';
import { turnedRows } from '../../../../../src/engine/simulate/solid/geometry/bodies';
import draw from '../../../../../src/engine/render/things/draw.wgsl?raw';
import kind from '../../../../../src/engine/render/shaders/kind.wgsl?raw';

const shader = `
${draw.match(/struct PlacedItem \{[^}]+\}/)![0]}
${kind.match(/fn turned\([^}]+\}/)![0]}
${draw.match(/fn placedTurn\([^}]+\}/)![0]}
@group(0) @binding(0) var<storage, read> items: array<PlacedItem>;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outPoints: array<vec4f>;
@compute @workgroup_size(1) fn check(@builtin(global_invocation_id) id: vec3u) {
  let item = items[0];
  outPoints[id.x] = vec4f(item.posHi + item.posLo + placedTurn(item, points[id.x].xyz), 1.0);
}`;

it.skipIf(!able).each([false, true])('places a solid F and its picture together (mirror twin %s)', mirrored => {
  const up = unit([3, 4, -5]), north = unit([3, 4, 5]), rotation = [...standing(up)] as [number, number, number, number];
  const [right, down] = facingRows(north, up), position: Vector3 = [4, -3, 2];
  const items = new Float32Array(INSTANCE_WORDS);
  putInstance(items, new Uint32Array(items.buffer), 0, {
    cellIndex: 0, archetypeIndex: 0, position, rotation, mirrored, radiusM: 4, scaleM: 1, reflectance: [0, 0, 0],
  });
  const points: Vector3[] = [[0, 0, 0], [0, 0, 3], [2, 0, 3], [0, 0, 1.5], [1, 0, 1.5], [1, .25, 1.5]];
  const data = Float32Array.from(points.flatMap(p => [...p, 1]));
  const picture = runNative(shader, [items, data, new Float32Array(data.length)], points.length);
  const solid = turnedRows(rotation, 1, position, mirrored);
  const screen = points.map(([x, y, z], i) => {
    const p: Vector3 = [picture[4*i]!, picture[4*i+1]!, picture[4*i+2]!];
    for (const k of [0, 1, 2]) {
      const j = 4*k;
      expect(p[k]).toBeCloseTo(solid[j]! * x + solid[j+1]! * y + solid[j+2]! * z + solid[j+3]!, 5);
    }
    return [dot(right, p), dot(down, p)] as const;
  });
  const [foot, top, long, middle, short] = screen;
  expect(top![1]).toBeLessThan(middle![1]);
  expect(middle![1]).toBeLessThan(foot![1]);
  expect(foot![0]).toBeCloseTo(top![0], 5);
  expect(long![0] - top![0]).toBeCloseTo(2, 5);
  expect(short![0] - middle![0]).toBeCloseTo(1, 5);
});
