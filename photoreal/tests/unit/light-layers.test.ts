import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { describe, expect, it } from 'vitest';
import march from '../../src/shaders/photometric/dust-volume-march.wgsl?raw';
import field from '../../src/shaders/photometric/stellar-field.wgsl?raw';
import { lightLayers } from '../../src/photometric/light-layers';

// The renderer inlines the stellar field ahead of the march.
const source = field + march;

describe('one march for several filter layers', () => {
  it.each([2, 3, 4])('carries %i layers and leaves the rest of the shader alone', (n) => {
    const out = lightLayers(source, n);
    expect(out).toContain(`alias Light = mat${n}x3f;`);
    expect(out.match(/textureStore\(out_t/g)).toHaveLength(n);
    // Each layer reads its own mean back, once per place that stores light.
    expect(out.match(/textureLoad\(prev_t, at, \d, 0\)/g)).toHaveLength(n);
    expect(out).not.toMatch(/textureLoad\(prev_t, vec2<i32>\([a-z.]+\), 0\)/);
    expect(out).not.toContain('#light-layers');
    // Every helper the march calls exists in both forms.
    const names = (code: string) => new Set([...code.matchAll(/fn (l_\w+)/g)].map(m => m[1]));
    expect(names(out)).toEqual(names(source));
  });

  it('ends rays and fades dust by the least and most opaque band of all layers', () => {
    const helpers = lightLayers(source, 2);
    const fn = (name: string) => helpers.match(new RegExp(`fn ${name}\\(.*\\n`))![0];
    const code = `
      alias Light = mat2x3f;
      ${['b_lo', 'b_hi', 'l_lo', 'l_hi'].map(fn).join('')}
      @group(0) @binding(0) var<storage, read_write> result: array<f32>;
      @compute @workgroup_size(1) fn main() {
        let k = Light(vec3f(2.5, 0.9, 1.0), vec3f(0.7, 0.02, 3.0));
        result[0] = l_lo(k);
        result[1] = l_hi(k);
      }`;
    const result = new Float32Array(2);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [result] });
    expect(result[0]).toBeCloseTo(0.02, 6);
    expect(result[1]).toBeCloseTo(3, 6);
  });

  it('refuses counts it cannot hold', () => {
    expect(() => lightLayers(source, 1)).toThrow(RangeError);
    expect(() => lightLayers(source, 5)).toThrow(RangeError);
  });
});
