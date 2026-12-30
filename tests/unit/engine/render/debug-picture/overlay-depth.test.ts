import { expect, it } from 'vitest';
import flat from '../../../../../src/engine/render/debug-picture/pass.wgsl?raw';
import overlay from '../../../../../src/engine/render/debug-picture/marks/pass.wgsl?raw';
import { NEAR_M } from '../../../../../src/engine/render/debug-picture/view';
import { createSurfaceHitGrid, SURFACE_HIT_FLOATS, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { able, drawNative } from '../../../helpers/native';

it.skipIf(!able)('occludes marks behind opaque hits and shows the same marks when drawing through', () => {
  const shipping = overlay.slice(0, overlay.indexOf('fn inkAt'))
    .replace('@group(1) @binding(0)', '@group(0) @binding(1)')
    .replace('@group(1) @binding(1)', '@group(0) @binding(2)')
    .replace('override surfaceHitRows: u32;', 'const surfaceHitRows = ' + SURFACE_HIT_FLOATS / 4 + 'u;');
  const shader = [
    flat.slice(0, flat.indexOf('@group(0) @binding(1)')), shipping, 'const nearM = ' + NEAR_M + ';',
    '@group(0) @binding(3) var<storage, read_write> result: array<f32>;',
    '@compute @workgroup_size(1)',
    'fn check(@builtin(global_invocation_id) id: vec3u) {',
    '  let depth = nearM / select(20.0, 5.0, id.x == 0u);',
    '  result[id.x] = select(0.0, 1.0, behindSurface(vec4f(f32(id.x) + 0.5, 0.5, depth, 1.0)));',
    '}',
  ].join('\n');
  const view = new Float32Array(24);
  view[11] = 80;
  const grid = createSurfaceHitGrid(4, 1);
  for (let x = 0; x < 3; x++) writeSurfaceHit(grid, x, 0, {
    distanceM: 10, emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [0, 0, 0], transmission: x < 2 ? [0, 0, 0] : [1, 1, 1],
  });
  const run = (withDepth: boolean) => [...drawNative(shader, [view, Uint32Array.of(0, 4, 1, +withDepth), grid.data, new Float32Array(4)], [4, 1], 1)];
  expect(run(true)).toEqual([0, 1, 0, 0]);
  expect(run(false)).toEqual([0, 0, 0, 0]);
});
