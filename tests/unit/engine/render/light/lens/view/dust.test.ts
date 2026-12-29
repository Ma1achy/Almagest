import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { expect, it } from 'vitest';
import { viewCode } from '../../../../../../../src/engine/render/light/lens/view-rows';

it('draws a lensed star only where its foreground sky is complete', () => {
  const code = `
    @group(1) @binding(0) var<storage, read_write> seen: array<f32>;
    @group(1) @binding(1) var<storage, read> complete: array<u32>;
    struct FarLight { light: vec3f, through: vec3f, whole: u32 }
    fn far_light(d: vec3f) -> FarLight {
      return FarLight(vec3f(0.0), vec3f(0.25), complete[0]);
    }
    fn far_veil(d: vec3f, far: f32) -> vec3f {
      return select(vec3f(1.0), vec3f(0.25), complete[0] != 0u);
    }
    ${viewCode('flight')}
    @compute @workgroup_size(1) fn probe() {
      let light = star_sky(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.01, 0.0), vec3f(0.0, 0.0, 0.01), 1.0);
      seen[0] = light.x;
    }
  `;
  const cell = 64 * 256 + 128;
  const cells = new Uint32Array(128 * 256 + 1).fill(1, cell + 1);
  const star = Float32Array.of(1, 0, 0, 5, 1, 1, 1, 1);
  const slide = new Float32Array(4 * (1 + 2 * 2));
  slide.set([0, 1, 2, 1]);
  const read = (complete: number) => {
    const seen = Float32Array.of(NaN);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probe', 1, {
      0: { 3: slide, 4: cells, 5: star },
      1: [seen, Uint32Array.of(complete)],
    });
    return seen[0];
  };
  expect(read(0)).toBe(0);
  expect(read(1)).toBeCloseTo(0.25 * 1.6 / Math.PI / 0.01 ** 2, 2);
});
