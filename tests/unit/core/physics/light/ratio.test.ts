import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { FULL_SPECTRUM_BAND, TWELVE_BANDS, bandByName } from '../../../../../src/core/physics/light/spectrum/bands';

it('round trips every band including the whole spectrum', () => {
  const bands = [...TWELVE_BANDS, FULL_SPECTRUM_BAND];
  expect(new Set(bands.map(b => b.id)).size).toBe(bands.length);
  for (const band of bands) expect(bandByName(band.id)).toEqual({ ok: true, value: band });
  expect(bandByName('full')).toEqual(bandByName('full-spectrum'));
});

it('keeps equal, falling and rising ratios in the Wien tail and the low frequency limit', () => {
  const shader = readFileSync('src/core/physics/light/emission/ratio.wgsl', 'utf8') + `
@group(0) @binding(0) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  result[0] = vec4f(radiation_ratio(vec3f(85, 99, 101), vec3f(85, 100, 100)), 0.0);
  result[1] = vec4f(radiation_ratio(vec3f(1e-8, 1, 2), vec3f(2e-8, 2, 1)), 0.0);
}`;
  const out = new Float32Array(8);
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: out } });
  expect(out[0]).toBe(1);
  expect(out[1]).toBeCloseTo(1 / Math.E, 6);
  expect(out[2]).toBeCloseTo(Math.E, 6);
  expect(out[4]).toBeCloseTo(.5, 6);
  expect(out[5]).toBeCloseTo(1 / (1 + Math.E), 6);
  expect(out[6]).toBeCloseTo(1 + Math.E, 6);
});
