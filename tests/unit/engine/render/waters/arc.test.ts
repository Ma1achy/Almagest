import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { add, dot, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import arc from '../../../../../src/engine/render/waters/surface/arc.wgsl?raw';

it('puts the sea where the ray meets the ball, and not on the flat triangle under it', () => {
  const radiusM = 6e6, wideM = 4.5e5;
  const corners = ([[0, 0], [wideM, 0], [0, wideM]] as const).map(([x, y]) => scale(unit([x, y, radiusM]), radiusM));
  const eyes: Vector3[] = [[0, 0, 1.6e7], [9e6, 0, 9e6], [0, -1.4e7, 8e6], [2e5, 2e5, 6.05e6]];
  const shares: Vector3[] = [[1, 0, 0], [0.5, 0.5, 0], [0.4, 0.3, 0.3], [0.1, 0.2, 0.7]];
  const sides2 = [0, 1, 2].map(i => { const d = sub(corners[i]!, corners[(i + 1) % 3]!); return dot(d, d); });
  const rays = eyes.flatMap(eye => shares.map(w => ({ eye, w, place: w.reduce((sum, share, i) => add(sum, scale(corners[i]!, share)), [0, 0, 0] as Vector3) })));
  const given = new Float32Array(rays.flatMap(({ eye, w, place }) => [...sub(place, eye), 0, ...place, 0, ...w, 0]));
  const out = new Float32Array(rays.length);
  new WgslExec(new WgslParser().parse(`${arc}
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> answer: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = 3u * id.x;
  answer[id.x] = water_to_ball(given[at].xyz, given[at + 1u].xyz, water_under_ball(given[at + 2u].xyz, vec3f(${sides2.join(', ')})));
}`)).dispatchWorkgroups('main', [rays.length, 1, 1], { 0: { 0: given, 1: out } });
  let flatM = 0;
  rays.forEach(({ eye, place }, i) => {
    const met = add(eye, scale(sub(place, eye), out[i]!));
    flatM = Math.max(flatM, radiusM - Math.hypot(...place));
    expect(Math.abs(Math.hypot(...met) - radiusM), 'ray ' + i).toBeLessThan(10);
  });
  expect(flatM, 'the flat triangle lies far under it').toBeGreaterThan(3000);
});
