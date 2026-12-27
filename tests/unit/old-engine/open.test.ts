import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { pack } from '../../../src/makers/craft/laid/mesh';
import kindWgsl from '../../../src/engine/kind.wgsl?raw';

it('travels in a word with its normal', () => {
  const ways = Array.from({ length: 60 }, (_, i) => { const z = 1 - 2 * (i + 0.5) / 60, a = i * 2.4, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }), s = ways.map((_, i) => i / 59), n = ways.length;
  const { words } = pack({ p: Array<number>(3 * n).fill(0), n: ways.flat(), uv: Array<number>(2 * n).fill(0), c: Array<number>(4 * n).fill(1), mat: Array<number>(n).fill(0), index: [], s }, true), asked = Uint32Array.from({ length: n }, (_, i) => words[6 * i + 3]!), out = new Float32Array(8 * n), from = kindWgsl.indexOf('// A unit vector in two numbers'), short = kindWgsl.indexOf('// A unit vector and a share');
  new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> asked: array<u32>;\n@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;\n${kindWgsl.slice(from, kindWgsl.indexOf('// Size of a thing'))}\n${kindWgsl.slice(short, kindWgsl.indexOf('// How a part of a thing lies now'))}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let w = asked[id.x]; let v = short_way(w); out[2u * id.x] = vec4f(v, f32((w >> 24u) & 255u) / 255.0); let q = short_word(v, f32((w >> 24u) & 255u) / 255.0); out[2u * id.x + 1u] = vec4f(short_way(q), f32((q >> 24u) & 255u) / 255.0); }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: asked, 1: out } });
  ways.forEach((w, i) => { for (const o of [0, 4]) { expect(w[0]! * out[8 * i + o]! + w[1]! * out[8 * i + o + 1]! + w[2]! * out[8 * i + o + 2]!, `way ${i}`).toBeGreaterThan(0.999998 - (o ? 1e-6 : 0)); expect(out[8 * i + o + 3]!).toBeCloseTo(s[i]!, 2); } });
});
