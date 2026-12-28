import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import kindWgsl from '../../../../src/engine/render/shaders/kind.wgsl?raw';

describe('past the picture a smooth thing mirrors', () => {
  it('and says its share in each band in one word', () => {
    const out = new Float32Array(8); new WgslExec(new WgslParser().parse(`${kindWgsl.slice(kindWgsl.indexOf('fn pack_share('))}
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main() { out[0] = vec4f(unpack_share(pack_share(vec3f(1.0, 0.77, 0.34))), 0.0); out[1] = vec4f(f32(pack_share(vec3f(0.0)) != 0u)); }`)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: out } });
    [1, .77, .34].forEach((x, i) => expect(out[i]).toBeCloseTo(x, 2)); expect(out[4]).toBe(1);
  });
});
