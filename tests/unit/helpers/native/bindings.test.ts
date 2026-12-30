import { expect, it } from 'vitest';
import { able, drawNative } from './index';

it.runIf(able)('returns the selected binding and reverses the bits of a sampling round', () => {
  const code = `
@group(0) @binding(0) var<storage, read_write> answers: array<u32>;
@group(0) @binding(1) var<storage, read> rounds: array<u32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  answers[id.x] = reverseBits(rounds[id.x]);
}`;
  const out = drawNative(code, [new Uint32Array(3), new Uint32Array([1, 2, 3])], [3, 1], 2, 0);
  expect([...new Uint32Array(out.buffer)]).toEqual([0x80000000, 0x40000000, 0xc0000000]);
});
