import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import lace from '../../../../../src/engine/render/waters/foam/lace.wgsl?raw';
import { scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { eastNorthAt } from '../../../../../src/makers/land/waters/compass';
import { drawnOut } from '../../../../../src/engine/render/waters/foam/drawn-out';

const at: Vector3 = scale(unit([0.2, 0.1, 0.97]), 6.371e6);
const drawn = drawnOut(at, [20, 0]);
const cut = lace.slice(lace.indexOf('struct LacePlace'), lace.indexOf('// source: sea-maker/core foam.rs torn'));

function placed(points: readonly (readonly [number, number, number, number])[]) {
  const code = `@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> answer: array<vec4f>;
${cut}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = given[id.x];
  let p = lace_drawn_out(vec2i(g.xy), g.zw, ${drawn}u);
  answer[id.x] = vec4f(vec2f(p.originM), p.x);
}`;
  const out = new Float32Array(4 * points.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: new Float32Array(points.flat()), 1: out } });
  return points.map((_, i) => [out[4 * i]! + out[4 * i + 2]!, out[4 * i + 1]! + out[4 * i + 3]!] as const);
}

it('leaves foam as it is in a breeze and draws it out along a gale', () => {
  expect(drawnOut(at, [10, 0])).toBe(0);
  expect(drawn).toBeGreaterThan(1);
  const [east] = eastNorthAt(unit(at)), long = Math.hypot(east[0], east[1]), [x, y] = [east[0] / long, east[1] / long];
  const [here, on, across] = placed([[1274, 637, 0, 0], [1274, 637, x, y], [1274, 637, -y, x]]);
  expect(Math.hypot(on![0] - here![0], on![1] - here![1])).toBeLessThan(0.75);
  expect(Math.hypot(across![0] - here![0], across![1] - here![1])).toBeGreaterThan(1.1);
});

it('lays one pattern whichever whole metres a place is counted from', () => {
  const [a, b] = placed([[-3000123, 5123456, 7.25, -3.5], [-3000120, 5123450, 4.25, 2.5]]);
  expect(a![0]).toBeCloseTo(b![0], 0);
  expect(a![1]).toBeCloseTo(b![1], 0);
});
