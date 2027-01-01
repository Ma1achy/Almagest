import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { runNative } from '../../../helpers/native';

export function run(words: Uint32Array, given: Float32Array, n: number, each: number, body: string): Float32Array {
  return materialProbe(each, body)(words, given, n);
}

export const probeCode = (each: number, body: string) => `${matterCode()}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x; let o = i * ${each}u; ${body} }`;

export function materialProbe(each: number, body: string) {
  const code = probeCode(each, body);
  return (words: Uint32Array, given: Float32Array, n: number) => runNative(code, [words, given, new Float32Array(n * each)], n);
}
