import { expect, it } from 'vitest';
import composeWgsl from '../../../../../src/engine/render/picture/compose.wgsl?raw';
import { able, drawNative } from '../../../helpers/native';

const ROUNDS = 64;

it.runIf(able)('walks the first round through the middle of a pixel, and those after it evenly through all of it', () => {
  const step = [/^fn pic_plastic\(.*$/m, /^fn pic_step_aside\([\s\S]*?\n\}/m].map(law => law.exec(composeWgsl)![0]).join('\n');
  const code = `${step}
@group(0) @binding(0) var<storage, read_write> out: array<vec2f>;
@compute @workgroup_size(8) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = pic_step_aside(id.x, 0.37); }`;
  const [first, ...rest] = Array.from({ length: ROUNDS + 1 }, () => [0, 0] as [number, number]), drawn = drawNative(code, [new Float32Array(2 * (ROUNDS + 8))], [ROUNDS + 8, 1], 1, 0);
  first!.splice(0, 2, drawn[0]!, drawn[1]!);
  rest.forEach((at, i) => { at[0] = drawn[2 * (i + 1)]!; at[1] = drawn[2 * (i + 1) + 1]!; });
  expect(first).toEqual([0, 0]);
  for (const at of rest) for (const x of at) expect(Math.abs(x)).toBeLessThanOrEqual(0.5);
  for (const right of [false, true]) for (const low of [false, true])
    expect(Math.abs(rest.filter(([x, y]) => x > 0 === right && y > 0 === low).length - ROUNDS / 4)).toBeLessThanOrEqual(2);
});
