import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { broken } from '../../../../../src/core/result';
import { matterCode } from '../../../../../src/engine/render/matter/compose';

export const exact = (code: string) => { const out = code.replace('{ return a * b; }', '{ let lo = (a & 65535u) * (b & 65535u); let hi = ((a >> 16u) & 65535u) * (b & 65535u) + (a & 65535u) * ((b >> 16u) & 65535u); return lo + (hi & 65535u) * 65536u; }'); if (out === code) broken('Find the mm product in the matter shader'); return out; };
export function run(words: Uint32Array, given: Float32Array, n: number, each: number, body: string): Float32Array {
  return materialProbe(each, body)(words, given, n);
}

export function materialProbe(each: number, body: string) {
  const exec = new WgslExec(new WgslParser().parse(`${exact(matterCode()).replace('0xffffffffu', '0xffff00u')}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x; let o = i * ${each}u; ${body} }`));
  return (words: Uint32Array, given: Float32Array, n: number) => {
    const out = new Float32Array(n * each);
    exec.dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: words, 1: given, 2: out } });
    return out;
  };
}
