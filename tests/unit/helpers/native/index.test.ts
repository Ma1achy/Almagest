import { expect, it } from 'vitest';
import { runNative } from './index';

it('keeps the scalar after each three-component vector at byte twelve in storage', () => {
  const code = `
struct Record { a: vec3f, b: f32, c: vec3i, d: i32, e: vec3u, f: u32 }
@group(0) @binding(0) var<storage, read> records: array<Record>;
@group(0) @binding(1) var<storage, read_write> answer: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let r = records[id.x];
  answer[3u * id.x] = vec4f(r.a, r.b);
  answer[3u * id.x + 1u] = vec4f(vec3f(r.c), f32(r.d));
  answer[3u * id.x + 2u] = vec4f(vec3f(r.e), f32(r.f));
}`;
  const data = new Float32Array(24), words = new Int32Array(data.buffer);
  for (let i = 0; i < data.length; i++) (i % 12 < 4 ? data : words)[i] = i + 1;
  const result = runNative(code, [data, new Float32Array(24)], 2);
  expect([...result], 'Keep three-component vectors packed in the emulated storage buffer').toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
});
it('reads the first two of a stored three-component vector', () => {
  const code = `
@group(0) @binding(0) var<storage, read> records: array<vec3f>;
struct One { a: vec3f, b: f32 }
@group(0) @binding(1) var<storage, read> ones: array<One>;
@group(0) @binding(2) var<storage, read_write> answer: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { answer[id.x] = vec4f(ones[id.x].a.xy, records[id.x].xy); }`;
  const result = runNative(code, [new Float32Array([1, 2, 3, 0]), new Float32Array([5, 6, 7, 8]), new Float32Array(4)], 1);
  expect([...result.slice(0, 4)]).toEqual([5, 6, 1, 2]);
});
