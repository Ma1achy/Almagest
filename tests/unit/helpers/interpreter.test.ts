import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { expect, it } from 'vitest';

const HASH = 0x9e3779b1, wrapped = (a: number, b: number) => Math.imul(a, b) >>> 0;
const words = [0xff000000, 0x80000001, 3, 7, 0x7fffffff, 0xffffffff, HASH, 1], signed = [-8, 2147483647, -2147483648, 3, 65537];

function answer(type: 'u32' | 'i32' | 'f32', body: string): number {
  const exec = new WgslExec(new WgslParser().parse(`
@group(0) @binding(0) var<storage, read_write> out: array<${type}>;
@group(0) @binding(1) var<storage, read> w: array<u32>;
@group(0) @binding(2) var<storage, read> n: array<i32>;
@compute @workgroup_size(1) fn main() { ${body.includes('out[0]') ? body : `out[0] = ${body};`} }`));
  const out = new { u32: Uint32Array, i32: Int32Array, f32: Float32Array }[type](1);
  exec.dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: out, 1: new Uint32Array(words), 2: new Int32Array(signed) } });
  return out[0]!;
}

// source: WGSL, arithmetic, bit, comparison and conversion expressions; the shader reads w and n above, so that nothing is folded while it is parsed
it.each<[what: string, type: 'u32' | 'i32' | 'f32', body: string, want: number]>([
  ['a right shift of a large u32', 'f32', 'f32(w[0] >> 24u)', 255],
  ['a right shift of a share packed beside a count', 'f32', 'f32((w[7] | (w[5] << 24u)) >> 24u)', 255],
  ['a right shift of a negative i32', 'i32', 'n[0] >> 1u', -4],
  ['a right shift in place', 'f32', 'var x = w[0]; x >>= 28u; out[0] = f32(x);', 15],
  ['a loop that halves', 'u32', 'var k = 0u; for (var s = w[1]; s > 0u; s >>= 1u) { k += 1u; } out[0] = k;', 32],
  ['a left shift into the top bit', 'f32', 'f32(w[2] << 31u)', 0x80000000],
  ['division of a large u32', 'u32', 'w[0] / w[2]', 1426063360],
  ['division that leaves a rest', 'f32', 'f32(w[3] / 2u * 2u)', 6],
  ['division of rows', 'f32', 'f32((vec2u(w[0], w[3]) / vec2u(w[2], 2u)).y)', 3],
  ['division of a negative i32', 'f32', 'f32(n[0] / n[3])', -2],
  ['remainder of a large u32', 'u32', 'w[0] % w[3]', 0xff000000 % 7],
  ['remainder of a negative i32', 'i32', 'n[0] % n[3]', -2],
  ['remainder of a wrapped product', 'u32', '(w[6] * w[6]) % 1000u', wrapped(HASH, HASH) % 1000],
  ['a large u32 as a float', 'f32', 'f32(w[0] | w[7])', Math.fround(0xff000001)],
  ['a turned u32 as a float', 'f32', 'f32(~w[2])', Math.fround(0xfffffffc)],
  ['an i32 as a u32', 'f32', 'f32(u32(n[0]))', Math.fround(0xfffffff8)],
  ['a large u32 as an i32', 'f32', 'f32(i32(w[0]))', -16777216],
  ['comparison of large u32s', 'f32', 'select(0.0, 1.0, (w[0] | w[7]) > w[4])', 1],
  ['comparison after a wrap below nought', 'f32', 'select(0.0, 1.0, w[7] - w[2] > w[4])', 1],
  ['comparison of rows', 'f32', 'select(0.0, 1.0, all(vec2u(w[0], w[5]) > vec2u(w[4], w[4])))', 1],
  ['the larger of large u32s', 'u32', 'max(w[0] | w[7], w[4])', 0xff000001],
  ['a u32 that runs over', 'f32', 'f32(w[5] + w[7])', 0],
  ['a row that runs over', 'f32', 'f32((vec2u(w[0], w[5]) + vec2u(1u, 1u)).y)', 0],
  ['an i32 that runs over', 'f32', 'f32(n[1] + 1)', -2147483648],
  ['an i32 that runs under', 'i32', 'n[2] - 1', 2147483647],
  ['a product of i32s that wraps', 'f32', 'f32(n[4] * n[4])', 131073],
  ['a product that wraps', 'u32', 'w[6] * w[5]', wrapped(HASH, -1)],
  ['a hash of three products', 'u32', '((w[6] * w[6]) ^ w[0]) * w[4]', wrapped(wrapped(HASH, HASH) ^ 0xff000000, 0x7fffffff)],
  ['a product in place', 'f32', 'var x = w[6]; x *= x; out[0] = f32(x);', Math.fround(wrapped(HASH, HASH))],
  ['a product of rows', 'u32', '(vec2u(w[6], w[0]) * vec2u(w[6], w[2])).x', wrapped(HASH, HASH)],
  ['every bit of a u32 in a row', 'u32', 'vec3<u32>(w[6]).z', HASH],
  ['a row chosen lane by lane', 'u32', 'select(vec2u(0u), vec2u(w[6]), vec2<bool>(true, false)).x', HASH],
  ['floats beyond the range of a row of u32', 'u32', 'vec3u(vec3f(3.9, -1.0, 5e9)).z', 0xffffffff],
  ['the bits of a full word', 'u32', 'countOneBits(w[5])', 32],
])('reads %s as WGSL does', (_, type, body, want) => { expect(answer(type, body)).toBe(want); });
