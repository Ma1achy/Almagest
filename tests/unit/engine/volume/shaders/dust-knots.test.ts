import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import knots from '../../../../../src/engine/volume/shaders/dust-depths.wgsl?raw';

// The knots the march writes depths at, and the steps the star pass reads them with.
it('steps between the dust knots add up to the knots, and to all of the dust', () => {
  for (const total of [.001, .4, 3, 52]) {
    const out = new Float32Array(16);
    new WgslExec(new WgslParser().parse(`${knots}
      @group(0) @binding(0) var<storage, read_write> result: array<f32>;
      @compute @workgroup_size(1) fn main() {
        let r = dv_knot_ratio(f32(${total}));
        let s = dv_knot_steps(f32(${total}));
        for (var q = 0u; q < 8u; q++) { result[q] = dv_knot(r, q); }
        for (var q = 0u; q < 4u; q++) { result[8u + q] = s[0][q]; result[12u + q] = s[1][q]; }
      }`)).dispatchWorkgroups('main', 1, { 0: [out] });
    let sum = 0;
    for (let q = 0; q < 7; q++) { expect(out[q]! / total).toBeCloseTo(sum / total, 2); sum += out[8 + q]!; }
    expect(out[7]! / total).toBeCloseTo(1, 2);
    expect(sum / total).toBeCloseTo(1, 2);
    // Thin dust keeps even steps; through the Galaxy the first is still thinner than half a magnitude.
    if (total < .01) expect(out[1]! / total).toBeCloseTo(1 / 7, 2);
    expect(out[1]).toBeLessThan(.5);
  }
});

it('finds a pixel of the picture on a march of its own, smaller picture', () => {
  // march_place of dust-depths.wgsl, by its own text.
  const body = /fn march_place\([^)]*\) -> vec2f \{([\s\S]*?)\n\}/.exec(knots)![1]!; expect(body).toContain('select(0.5, f32(texels.y) / height, 2.0 * f32(texels.y) < height)');
  const place = (pixel: number, texels: number, height: number) => (pixel + .5) * (2 * texels < height ? texels / height : .5) - .5;
  // Half: as ever. Odd heights have one row of texels more than half and are still halved.
  for (const h of [472, 945, 1890]) for (const p of [0, 1, 7, h - 1]) expect(place(p, Math.ceil(h / 2), h)).toBeCloseTo(p * .5 - .25, 12);
  // Smaller: both edges of the picture lie on the edges of the texels, whatever the share.
  for (const share of [.4, .5, 2 / 3, .8]) { const h = 1890, n = Math.round(h * share / 2); expect(place(-.5, n, h)).toBeCloseTo(-.5, 12); expect(place(h - .5, n, h)).toBeCloseTo(n - .5, 12); }
});
