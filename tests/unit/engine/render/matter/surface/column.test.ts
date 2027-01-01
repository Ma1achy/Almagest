import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import shaft from '../../../../../../src/engine/render/matter/surface/shaft.wgsl?raw';
import sky from '../../../../../../src/engine/render/matter/surface/sky.wgsl?raw';
import { reachableShader } from '../../../../../../src/engine/render/matter/surface/reachable';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { dayRows, lampAt } from './day-rows';

it.runIf(able)('counts a blocked part of the stellar disc once, even at sunrise', () => {
  const code = `
@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
${reachableShader(shaft, ['shaftAt', 'atmosphere'])}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let body = atmosphere(id.x);
  let up = select(vec3f(0,0,1), vec3f(1,0,0), id.x == 4u);
  result[id.x] = shaftAt(body,0u,vec3f(0.0),up,0.0,0.0).visible;
}`;
  const half = [0,0,50,Math.SQRT1_2];
  const away = [0,0,150,2];
  const rows = [[away,away], [half,away], [half,half], [[-.5,0,50,.5],[.5,0,50,.5]], [half,half], [[0,0,50,2],half]];
  const inputs = dayRows(...rows.map(row => ({ occluders: row.map(([x, y, z, radiusM], i) => ({ id: 'ball ' + i, positionM: [x!, y!, z!] as Vector3, radiusM: radiusM! })), lamps: [lampAt([0, 0, 100], 2)] })));
  const actual = runNative(code, [inputs, new Float32Array(rows.length)], rows.length);
  for (const [i, value] of [1,.5,.5,.5,.25,0].entries()) expect(Math.abs(actual[i]! - value)).toBeLessThan(.01);
});

it.runIf(able)('lets the Sun set for a mountain top where the ball hides it, and for a plain where the plain does', () => {
  const lit = (law: string) => {
    const code = `
@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
${reachableShader(law, ['shaftAt', 'atmosphere'])}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let body = atmosphere(id.x);
  result[id.x] = shaftAt(body,0u,vec3f(0.0),vec3f(0,0,1),0.0,select(3000.0,0.0,id.x == 3u)).visible;
}`;
    // source: cos a = R / (R + h), a peak of 3 km on the Moon sees 3.366 degrees below level
    const dip = Math.acos(1.7374e6 / 1.7404e6), far = 1.5e11;
    const inputs = dayRows(...[dip - .01, dip, dip + .01, dip - .01].map(down => ({ radiusM: 1.7374e6, lamps: [lampAt([far * Math.cos(down), 0, -far * Math.sin(down)], 7e8)] })));
    return runNative(code, [inputs, new Float32Array(4)], 4);
  };
  const seen = lit(shaft);
  for (const [i, value] of [1, .5, 0, 0].entries()) expect(Math.abs(seen[i]! - value)).toBeLessThan(.03);
  expect(lit(shaft.replace('discAbove(elevation + dip', 'discAbove(elevation'))[0]).toBe(0);
});

it.runIf(able)('integrates vertical and tangent exponential columns to the top of the sky', () => {
  const code = `
@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
${reachableShader(shaft + sky, ['chordColumns', 'atmosphere'])}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let body = atmosphere(0u);
  let riseM = 16.0 * body.scaleM;
  let tangentM = sqrt(riseM * (2.0 * body.radiusM + riseM));
  let stepM = select(vec3f(0,0,riseM), vec3f(tangentM,0,0),id.x == 1u) / 16.0;
  var column = 0.0;
  for (var i = 0u; i < 16u; i++) {
    column += chordColumns(body, vec3f(0,0,body.radiusM) + (f32(i) + 0.5) * stepM, stepM);
  }
  result[id.x] = column;
}`;
  const actual = runNative(code, [dayRows({ radiusM: 6371000, scaleM: 8000 }), new Float32Array(2)], 2);
  // source: integral of exp(-(hypot(R,x)-R)/H) dx/H at R=6371000 m and H=8000 m, to 16 scale heights.
  const radius = 6371000 / 8000;
  const step = Math.sqrt(16 * (2 * radius + 16)) / 65536;
  let tangent = 0;
  for (let i = 0; i < 65536; i++) tangent += step * Math.exp(radius - Math.hypot(radius, (i + .5) * step));
  expect(Math.abs(actual[0]! / (1 - Math.exp(-16)) - 1)).toBeLessThan(.0003);
  expect(Math.abs(actual[1]! / tangent - 1)).toBeLessThan(.0001);
});
