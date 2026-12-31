import { expect, it } from 'vitest';
import rayStep from '../../../../src/core/math/integration/ray-step.wgsl?raw';
import rayWork from '../../../../src/core/math/integration/ray-work.wgsl?raw';
import { marchPlaces } from '../../../../tools/checks/wgsl/marches.mjs';
import { able, drawNative } from '../../helpers/native';

it.runIf(able)('always moves a ray on, however far it has come and however small the step', () => {
  const waysM = Float32Array.from({ length: 64 }, (_, i) => 10 ** (-3 + i * 0.6));
  const shader = `${rayStep}
    @group(0) @binding(0) var<storage, read> ways: array<f32>;
    @group(0) @binding(1) var<storage, read_write> told: array<f32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      var t = ways[id.x]; var stood = 0.0; var plain = 0.0;
      for (var i = 0u; i < 1000u; i++) {
        if (t + 1e-5 == t) { plain += 1.0; }
        let next = t + ray_step(t, 0.0, 1e-5);
        if (!(next > t)) { stood += 1.0; }
        t = next;
      }
      told[2u * id.x] = stood; told[2u * id.x + 1u] = plain;
    }`;
  const told = drawNative(shader, [waysM, new Float32Array(128)], [64, 1], 1);
  expect(told.filter((_, i) => i % 2 === 0).every(stood => stood === 0)).toBe(true);
  expect(Math.max(...told.filter((_, i) => i % 2 === 1)), 'a step of a hundredth of a millimetre is lost far out').toBe(1000);
});

it('finds a march that adds its step without the shared least one', () => {
  const found = (step: string, body = 'let p = o + d * t; if (inside(p)) { break; }') =>
    marchPlaces(new Map([['src/a/march.wgsl', `fn f() {\n  for (var i = 0u; i < 9u; i++) {\n    if (t >= end) { break; }\n    ${body}\n    t += ${step};\n  }\n}`]]));
  expect(found('gap')).toMatchObject([{ rule: 'march-step', line: 5 }]);
  expect(found('ray_step(t, gap, 0.1)')).toEqual([]);
  expect(found('light', 'sum = sum * t;')).toEqual([]);
});

it.runIf(able)('ends all the marches of one ray within one count of steps, whatever its list took first', () => {
  const listed = Uint32Array.from([0, 700, 6400, 25 * 1024]);
  const shader = `${rayWork}
    @group(0) @binding(0) var<storage, read> listed: array<u32>;
    @group(0) @binding(1) var<storage, read_write> told: array<u32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      ray_worked = listed[id.x] / RAY_ENTRIES_A_STEP;
      var steps = vec2u(0u);
      for (var march = 0u; march < 2u; march++) {
        var far = 0.0;
        while (far < f32(300u + 900000u * march)) {
          if (!ray_may_step()) { break; }
          far += ray_hurry();
          steps[march] += 1u;
        }
      }
      told[4u * id.x] = steps.x; told[4u * id.x + 1u] = steps.y; told[4u * id.x + 2u] = u32(ray_cut);
    }`;
  const told = new Uint32Array(drawNative(shader, [listed, new Uint32Array(16)], [4, 1], 1).buffer);
  for (const [i, entries] of listed.entries()) expect(told[4 * i]! + told[4 * i + 1]! + Math.floor(entries / 25)).toBeLessThanOrEqual(1024);
  expect(told[0], 'a usual march is not hurried').toBe(300);
  expect(told[2], 'and a far longer one still arrives').toBe(0);
  expect(told[14], 'a ray with nothing left says so').toBe(1);
});
