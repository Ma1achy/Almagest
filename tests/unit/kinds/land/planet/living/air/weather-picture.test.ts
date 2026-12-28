import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import trace from '../../../../../../../src/kinds/land/planet/living/air/earth.wgsl?raw';

it('is read in the strip where it was put', () => {
  const w = 100, h = 63, rows = Math.ceil(h / 4), full = 250 + rows, i = trace.indexOf('fn old_carried('), code = trace.slice(i, trace.indexOf('\n', i)).replace('textureDimensions(t_cloud).y', `${full}u`).replace(/living\.moved\.w/g, '0.5').replace('living.was[2].w', `${h}.0`).replace('living.was[1].w', `${w}.0`);
  expect(code).not.toMatch(/living|t_cloud/); const out = new Float32Array(2 * h);
  new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read_write> out: array<f32>;\n${code}\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = old_carried(vec2u(7u, id.x)); out[2u * id.x] = f32(p.x); out[2u * id.x + 1u] = f32(p.y); }`)).dispatchWorkgroups('main', [h, 1, 1], { 0: { 0: out } });
  for (let y = 0; y < h; y++) { const k = Math.floor(y / rows); expect([out[2 * y], out[2 * y + 1]]).toEqual([k * w + 7, 250 + y - k * rows]); }
});
