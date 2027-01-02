import { expect, it } from 'vitest';
import { able, drawNative, runNative } from './index';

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
it('scales a matrix of two columns of four and reads its columns', () => {
  const code = `
@group(0) @binding(0) var<storage, read> rows: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> answer: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let parts = mat2x4f(rows[0], rows[1]) * 2.0;
  answer[0] = parts[0];
  answer[1] = parts[1];
}`;
  expect([...runNative(code, [new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]), new Float32Array(8)], 1)]).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
});
it('draws the same picture with one thread and with four', () => {
  const code = `
struct Size { px: vec2u }
@group(0) @binding(0) var<uniform> size: Size;
@group(0) @binding(1) var<storage, read_write> picture: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { picture[id.y * size.px.x + id.x] = f32(id.x) + 100.0 * f32(id.y); }`;
  const draw = (threads: number) => [...drawNative(code, [new Uint32Array([16, 9]), new Float32Array(144)], [16, 9], threads)];
  const one = draw(1);
  expect(one[8 * 16 + 15]).toBe(815);
  expect(draw(4)).toEqual(one);
});
it('compiles a shader whose struct is named Row', () => {
  const code = `
struct Row { x: f32 }
@group(0) @binding(0) var<storage, read> rows: array<Row>;
@group(0) @binding(1) var<storage, read_write> answer: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { answer[id.x] = rows[id.x].x * 2.0; }`;
  const result = runNative(code, [new Float32Array([3.5]), new Float32Array(1)], 1);
  expect([...result]).toEqual([7]);
});

it('keeps shader binding types separate from C++ header types', () => {
  const code = `
struct FILE { x: f32 }
@group(0) @binding(0) var<storage, read> row: FILE;
@group(0) @binding(1) var<storage, read_write> answer: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { answer[id.x] = row.x * 2.0; }`;
  const result = runNative(code, [new Float32Array([3.5]), new Float32Array(1)], 1);
  expect([...result]).toEqual([7]);
});

it.each([2, 3, 4])('chooses each of %i lanes by its own truth, in a loop that the compiler unrolls', lanes => {
  const each = (of: (bit: number) => string) => Array.from({ length: lanes }, (_, lane) => of(1 << lane)).join(', '), rest = ', 0.0'.repeat(4 - lanes);
  const code = `
@group(0) @binding(0) var<storage, read_write> answer: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  for (var k = 0u; k < 16u; k++) {
    let far = vec${lanes}<bool>(${each(bit => `(k & ${bit}u) == ${bit}u`)});
    answer[32u * id.x + 2u * k] = vec4f(select(vec${lanes}f(0.0), vec${lanes}f(${each(bit => `${bit}.0`)}), far)${rest});
    answer[32u * id.x + 2u * k + 1u] = vec4f(select(0.0, 1.0, any(far)), select(0.0, 1.0, all(far)), 0.0, 0.0);
  }
}`;
  const result = runNative(code, [new Float32Array(128)], 1), every = (1 << lanes) - 1;
  for (let k = 0; k < 16; k++) {
    expect([...result.slice(8 * k, 8 * k + 4)]).toEqual([1, 2, 4, 8].map(bit => k & bit & every));
    expect([...result.slice(8 * k + 4, 8 * k + 6)]).toEqual([k & every ? 1 : 0, (k & every) === every ? 1 : 0]);
  }
});

it('refuses a comparison made into numbers, which it would read with the wrong sign', () => {
  const code = `
@group(0) @binding(0) var<storage, read_write> answer: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let row = vec4u(0u, 1u, 2u, 3u); let one = vec4f(row == vec4u(2u)); answer[id.x] = one.z; }`;
  expect(() => runNative(code, [new Float32Array(1)], 1)).toThrow('Choose between two rows with select');
});

it('takes numbers apart into share and power of two, and puts them together again', () => {
  const code = `
@group(0) @binding(0) var<storage, read_write> answer: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let v = answer[id.x].xyz;
  let one = frexp(v.x);
  answer[id.x] = vec4f(one.fract, f32(one.exp), ldexp(v, vec3i(3, 4, -2)).yz);
}`;
  expect([...runNative(code, [new Float32Array([12, 5, 3, 0])], 1)]).toEqual([.75, 4, 80, .75]);
});

it.runIf(able)('knows how long each of its lists is, past a list that the shader keeps to itself', () => {
  const told = runNative(`var<private> own: u32;
@group(0) @binding(0) var<storage, read> few: array<vec4f>;
@group(0) @binding(1) var<storage, read> many: array<u32>;
@group(0) @binding(2) var<storage, read_write> told: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { own = 1u; told[id.x] = f32(select(arrayLength(&few), arrayLength(&many), id.x == own)); }`, [new Float32Array(12), new Uint32Array(7), new Float32Array(2)], 2);
  expect([...told]).toEqual([3, 7]);
});

it('gives each list its own length where a function needs the later one first', () => {
  const answer = drawNative(`
fn lengths() -> f32 { return f32(arrayLength(&late)) + 100.0 * f32(arrayLength(&first)); }
var<private> own: f32 = 0.5;
@group(0) @binding(1) var<storage, read> late: array<f32>;
@group(0) @binding(0) var<storage, read> first: array<f32>;
@group(0) @binding(2) var<storage, read_write> answer: array<f32>;
@compute @workgroup_size(1) fn main() { answer[0] = lengths() + own; }`, [new Float32Array(7), new Float32Array(3), new Float32Array(1)], [1, 1]);
  expect(answer[0]).toBe(703.5);
});
