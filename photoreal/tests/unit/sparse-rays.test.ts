import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import rays from '../../src/shaders/photometric/dust-volume-rays.wgsl?raw';
import { rayJitter } from '../../src/photometric/dust-volume';

/** Texels a 4 x 4 grid of rays samples at one pattern code. */
function texels(code: number): string[] {
  const out = new Float32Array(32);
  new WgslExec(new WgslParser().parse(`${rays}
    @group(0) @binding(0) var<storage, read_write> o: array<f32>;
    @compute @workgroup_size(1) fn main() {
      for (var i = 0u; i < 16u; i++) {
        let t = dv_ray_texel(vec2<u32>(i % 4u, i / 4u), ${code}u);
        o[2u * i] = t.x; o[2u * i + 1u] = t.y;
      }
    }`)).dispatchWorkgroups('main', 1, { 0: [out] });
  return Array.from({ length: 16 }, (_, i) => `${out[2 * i]},${out[2 * i + 1]}`);
}

describe('sparse ray pattern', () => {
  it.each([[0, 1, 4, 4], [1, 2, 8, 4], [2, 4, 8, 8], [3, 9, 12, 12]])('density code %i visits every part once in %i frames', (code, n, w, h) => {
    const seen = Array.from({ length: n }, (_, p) => texels(code + 4 * p)).flat();
    expect(new Set(seen).size).toBe(w * h);
    expect(seen.length).toBe(w * h);
  });

  it.each([1, 2, 4, 9])('stratifies a texel over its own visits and a cell over its texels (%i phases)', n => {
    for (let d = 0; d < 3; d++) for (let phase = 0; phase < n; phase++) {
      const own = Array.from({ length: 16 }, (_, v) => rayJitter(v * n + phase, n)[d]!).sort((a, b) => a - b);
      const gaps = own.map((x, i) => (i ? x - own[i - 1]! : x + 1 - own[15]!));
      expect(Math.max(...gaps)).toBeLessThan(0.25); // every fourth Halton point would leave 0.75
    }
    const steps = Array.from({ length: n }, (_, i) => rayJitter(8 * n + i, n)[0]).sort((a, b) => a - b);
    for (let i = 1; i < n; i++) expect(steps[i]! - steps[i - 1]!).toBeCloseTo(1 / n, 6);
  });
});
