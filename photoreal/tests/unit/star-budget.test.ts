import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import {starFieldHeader} from '../../src/photometric/scene/star-counts';
import sky from '../../src/shaders/photometric/sky-and-lensing/sky-layers.wgsl?raw';
import stars from '../../src/shaders/photometric/star-population.wgsl?raw';

// Exercise the actual WGSL for one source footprint, including differently
// coloured stars competing for the same light and a star near the image edge.
it('conserves each band through the frame limit, rank fade and PSF', () => {
  const code = `
    @group(0) @binding(1) var<storage, read> star_header: array<vec4f, 24>;
    ${stars.slice(stars.indexOf('const STAR_EDGES'), stars.indexOf('fn star_psf_sigma'))}
    ${stars.slice(stars.indexOf('fn star_psf_axis'), stars.indexOf('fn star_log'))}
    ${sky.slice(sky.indexOf('const STAR_FADE'), sky.indexOf('@group(0) @binding(22)'))}
    @group(0) @binding(0) var<storage, read_write> data: array<f32>;
    @compute @workgroup_size(1)
    fn main() {
      let total = vec3f(8., 10., 4.);
      let available = total * star_reserved(data[38] - 10., data[39]);
      let a = vec3f(12., 24., 30.) * star_claim(vec2f(.3, .1)) * star_fade(.1 / data[0]);
      let b = vec3f(80., 60., 12.) * star_claim(vec2f(.65, -.6)) * star_fade(.4 / data[0]);
      let balance = star_balance(available, a + b);
      let scale = star_factor(balance);
      let residual = total - available + max(balance, vec3f(0.));
      for (var k = 0; k < 3; k++) {
        data[1+k] = residual[k];
        data[4+k] = a[k] * scale[k];
        data[7+k] = b[k] * scale[k];
      }
      for (var i = 0; i < 7; i++) {
        let p = f32(i) + .5;
        data[10+i] = star_axis(p, .2, 7., .85);
        data[17+i] = star_axis(p, .4, 7., .85);
        data[24+i] = star_axis(p, 1.15, 7., .85);
        data[31+i] = star_axis(p, 1.1, 7., .85);
      }
    }`;
  const exec = new WgslExec(new WgslParser().parse(code));
  const header = starFieldHeader(true, 4727);
  for (const [limit, magnitude] of [[.05, 6], [.12, 9], [.3, 14], [.5, 19], [1, 26]] as const) {
    const data = new Float32Array(40);
    data[38] = magnitude;
    data[39] = magnitude < 10 ? 0 : -99;
    data[0] = limit;
    exec.dispatchWorkgroups('main', 1, {0: [data, header]});
    for (const [k, total] of [8, 10, 4].entries()) {
      let resolved = 0;
      for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) {
        resolved += data[4+k]! * data[10+x]! * data[17+y]! + data[7+k]! * data[24+x]! * data[31+y]!;
      }
      expect(resolved > 0).toBe(limit > .1);
      expect(Math.abs((resolved + data[1+k]!) / total - 1)).toBeLessThan(.005);
    }
  }
});

it('funds a sparse bright star without changing the tile luminosity or over-drawing any band', () => {
  const code = `
    ${sky.slice(sky.indexOf('fn star_payment'), sky.indexOf('@group(0) @binding(22)'))}
    @group(0) @binding(0) var<storage, read_write> data: array<f32>;
    @compute @workgroup_size(1)
    fn main() {
      // A rounding error on a fully spent, zero-demand pixel must
      // never turn a negative multiplier into a positive residual.
      data[7] = star_balance(vec3f(-1e-7), vec3f(0.)).x;
      let a = vec3f(1., 2., 3.);
      let b = vec3f(3., 2., 1.);
      let demand = vec3f(6., 4., 3.);
      let deficit = demand - a;
      let funded = star_pool(a, demand, b, deficit, data[0]);
      let rest = star_pool(b, vec3f(0.), b, deficit, data[0]);
      let balance = star_balance(funded, demand);
      for (var i = 0; i < 3; i++) {
        data[i+1] = (star_factor(balance) * demand)[i];
        data[i+4] = rest[i];
      }
    }`;
  const exec = new WgslExec(new WgslParser().parse(code));
  for (const blend of [0, .25, .5, 1]) {
    const data = new Float32Array(8);
    data[0] = blend;
    exec.dispatchWorkgroups('main', 1, {0: [data]});
    expect(Math.abs(data[7]!)).toBe(0);
    expect(data[1]).toBeCloseTo(1 + 3 * blend);
    for (let k = 0; k < 3; k++) {
      expect(data[k+4]).toBeGreaterThanOrEqual(0);
      expect(data[k+1]! + data[k+4]!).toBeCloseTo(4, 5);
    }
  }
});

it('removes the expected bright tail once and never charges a shortfall to the catalogue', () => {
  const code = `
    ${stars.slice(stars.indexOf('fn population_fraction'), stars.indexOf('fn star_log'))}
    @group(0) @binding(0) var<storage, read_write> data: array<f32>;
    @compute @workgroup_size(1)
    fn main() {
      let remaining = vec3f(8.);
      let measured = vec3f(1., 6., 14.);
      let fraction = population_fraction(vec3f(10.), remaining, measured);
      let result = measured + fraction * remaining;
      for (var i = 0; i < 3; i++) { data[i] = result[i]; }
    }`;
  const data = new Float32Array(3);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, {0: [data]});
  expect(Array.from(data)).toEqual([9, 10, 14]);
});
