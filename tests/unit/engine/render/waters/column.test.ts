import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import { waterRows } from '../../../../../src/engine/render/debug-picture/scene';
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

it.runIf(able)('throws the rays of a pixel about its lobe so that their mean is the mirror of all its waves', () => {
  const RAYS = 4096, cases = [.01, .03, .06].flatMap(spread => [.9, .5, .25].map(high => ({ spread, high })));
  const code = shader + `
@group(0) @binding(0) var<storage,read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let given = array<vec2f, ${cases.length}>(${cases.map(({ spread, high }) => `vec2f(${spread}, ${high})`).join(', ')})[id.y];
  let up = vec3f(0.0, 0.0, 1.0);
  let dark = vec3f(0.0);
  let w = WaterAt(up, 3.0, up, given.x, up, 1.34, dark, 0.0, dark, 0.0, water_even_loss(dark), 0.0, dark, 0.0, 1.0, 1.0);
  let eye = vec3f(sqrt(1.0 - given.y * given.y), 0.0, given.y);
  let thrown = water_thrown(w, eye, fract(0.5 + f32(id.x) * vec2f(0.7548777, 0.5698403)));
  result[id.y * ${RAYS}u + id.x] = vec4f(thrown.ray, thrown.share);
}`;
  const out = drawNative(code, [new Float32Array(4 * RAYS * cases.length)], [RAYS, cases.length], 1);
  cases.forEach(({ spread, high }, c) => {
    let share = 0, lowest = 1;
    for (let i = 0; i < RAYS; i++) { const at = 4 * (c * RAYS + i); share += out[at + 3]! / RAYS; if (out[at + 3]! > 0) lowest = Math.min(lowest, out[at + 2]!); }
    expect(share, `slopes of ${spread}, an eye at ${high}`).toBeGreaterThan(.94);
    expect(share, `slopes of ${spread}, an eye at ${high}`).toBeLessThan(1.06);
    expect(lowest, 'no ray goes into the sea').toBeGreaterThan(0);
  });
});

it.runIf(able)('tells the light of a sea that no ray has met: dark blue where it is deep, its bed where it is shallow, black at night', () => {
  const rows = readFileSync('src/engine/render/waters/surface/plain.wgsl', 'utf8'), corner = resolveWgslImports('src/engine/render/waters/surface/plain.wgsl', file => readFileSync(file, 'utf8'));
  expect(rows).not.toContain('airAsk');
  const seas = [{ depthM: 4000, lit: 1 }, { depthM: .5, lit: 1 }, { depthM: 4000, lit: 0 }], store = new Float32Array(3 * seas.length * 4 * waterRows.rows);
  seas.forEach(({ depthM, lit }, n) => { for (let i = 0; i < 3; i++) waterRows.writeSome({ high: [0, 0, 6e6, 0], location: [0, 0, 0, depthM], sun: [.6, 0, .8, 0], beam: [lit, lit, lit, 0], sky: [.2 * lit, .2 * lit, .2 * lit, 0],
    extinction: [.35, .07, .03, 1.34], spread: [0, 0, 0, .35], returned: [.35, .07, .03, .07], returnedSpread: [0, 0, 0, .03], deep: [.002, .01, .03, 0], spectrum: [.03, 0, 0, 0] }, store, (3 * n + i) * waterRows.rows); });
  const out = drawNative(`${waterRows.wgsl()}
${corner}
@group(0) @binding(0) var<storage,read> volume_store: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let seen = water_plain(0u, -f32(id.x + 1u), vec2f(0.3, 0.3), vec3f(0.0, 0.0, 1.0), vec3f(1.0));
  result[2u * id.x] = vec4f(seen.light, 0.0);
  result[2u * id.x + 1u] = vec4f(seen.lets, 0.0);
}`, [store, new Float32Array(8 * seas.length)], [seas.length, 1], 2);
  const [light, lets] = [0, 4].map(at => seas.map((_, n) => [...out.slice(8 * n + at, 8 * n + at + 3)]));
  expect(light![0]![2]).toBeGreaterThan(2 * light![0]![0]!);
  expect(Math.max(...lets![0]!)).toBeLessThan(1e-6);
  expect(Math.min(...lets![1]!)).toBeGreaterThan(.5);
  expect(light![2]).toEqual([0, 0, 0]);
});
