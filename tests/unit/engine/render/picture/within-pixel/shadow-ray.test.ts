import { expect, it } from 'vitest';
import views from '../../../../../../src/engine/render/debug-picture/pass.wgsl?raw';
import sky from '../../../../../../src/engine/render/ground/sky.wgsl?raw';
import { lookAside } from '../../../../../../src/engine/render/picture/within-pixel/places';
import { able, runNative } from '../../../../helpers/native';

const FOCAL_PX = 900, AT = [[0, 0], [310.5, 220.5], [-479.5, 299.5]] as const, PLACE = [.4, -.3] as const;

it.runIf(able)('asks for the shadow at the place of the pixel through which the ground was looked at', () => {
  const view = /struct View \{[\s\S]*?\n\}/.exec(views)![0], way = /fn wayThrough\([\s\S]*?\n\}/.exec(sky)![0], row = new Float32Array(24);
  row.set([1, 0, 0, FOCAL_PX], 8); row.set([0, 1, 0], 12); row.set([0, 0, 1], 16);
  const code = `${view}
${way}
@group(0) @binding(0) var<storage, read> eye: array<View>;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = vec4f(wayThrough(eye[0], at[id.x].xy), 0.0); }`;
  const out = runNative(code, [lookAside({ floats: row, count: 1, stride: 24 }, PLACE), Float32Array.from(AT.flatMap(at => [...at, 0, 0])), new Float32Array(4 * AT.length)], AT.length);
  for (const [i, [x, y]] of AT.entries()) {
    const [right, down, back] = out.subarray(4 * i) as unknown as [number, number, number];
    expect(FOCAL_PX * right / -back - x).toBeCloseTo(PLACE[0], 2);
    expect(FOCAL_PX * down / -back - y).toBeCloseTo(PLACE[1], 2);
  }
});
