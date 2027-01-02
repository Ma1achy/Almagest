import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import { able, drawNative } from '../../../helpers/native';

const shader = resolveWgslImports('src/engine/render/waters/surface/shade.wgsl', file => readFileSync(file, 'utf8'));

it.runIf(able)('CHECK-column keeps the bed and the same source over 1024 tiny intervals or one', () => {
  const code = shader + `
@group(0) @binding(0) var<storage,read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = vec3f(0.0, 0.019, 0.41);
  let loss = WaterLoss(0.5 * k, k, 0.3 * k * k, 0.8 * k, 0.1 * k * k);
  let source = vec3f(1.0);
  let d = f32(id.x) * 0.25;
  let one = water_column(loss, source, 0.0, d);
  var many = WaterSeen(vec3f(0.0), vec3f(1.0));
  for (var i = 0u; i < 1024u; i++) { many = water_join(many, water_column(loss, source, f32(i) * d / 1024.0, d / 1024.0)); }
  result[id.x] = vec4f(abs(one.light - many.light), 0.0);
}`;
  const values = drawNative(code, [new Float32Array(512)], [128, 1], 2);
  const difference = Math.max(...values);
  console.log('CHECK-column maximum absolute error', difference);
  expect(difference).toBeLessThan(0.0001);
  expect(shader).toContain('clr_disc_response(eye');
});

it.runIf(able)('CHECK-ice turns transmitted sunlight into diffuse light below a closed floe', () => {
  const code = shader + `
@group(0) @binding(0) var<storage,read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let up = vec3f(0, 0, 1);
  let dark = vec3f(0.0);
  let w = WaterAt(up, 3, up, 0, up, 1.33, vec3f(CLR_PI), 0, dark, 0, water_even_loss(dark), 1, dark, 0, 1, 1);
  let eye = normalize(vec3f(f32(id.x), 0, -1));
  result[id.x] = vec4f(water_window(w, eye, dark, 0.01, 0.125), 1);
}`;
  const out = drawNative(code, [new Float32Array(8)], [2, 1], 2);
  for (const i of [0, 1, 2, 4, 5, 6]) expect(out[i]).toBeCloseTo(0.125, 6);
});

it.runIf(able)('CHECK-leads focuses the direct beam only through open water', () => {
  const code = shader + `
@group(0) @binding(0) var<storage,read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let up = vec3f(0, 0, 1);
  let dark = vec3f(0.0);
  let cover = f32(id.x) * 0.5;
  let w = WaterAt(up, 3, up, 0, up, 1.33, vec3f(1.0), 0, dark, 0, water_even_loss(dark), cover, dark, 0, 1, 1);
  let through = mix(1.0, 0.125, cover);
  result[id.x] = vec4f(water_down(w, through, 0.0).x, water_down(w, through, 1.0).x,
    water_down(w, through, 2.0).x, water_ice_light(w, through).x);
}`;
  const out = drawNative(code, [new Float32Array(12)], [3, 1], 2);
  expect([...out.slice(8)]).toEqual([0.125, 0.125, 0.125, 0.125]);
  expect(out[0]).toBe(0);
  expect(out[1]).toBeGreaterThan(0);
  expect(out[2]).toBeCloseTo(2 * out[1]!, 6);
  for (let i = 0; i < 4; i++) expect(out[i + 4]).toBeCloseTo((out[i]! + out[i + 8]!) / 2, 6);
});
