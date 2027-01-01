import { expect, it } from 'vitest';
import { airLaws } from '../../../../../src/engine/render/volume/air/laws';
import { runNative } from '../../../helpers/native';

it('masks unresolved waves by the same Gaussian slopes toward the star and the eye', () => {
  const code = [
    '@group(0) @binding(0) var<storage, read> volume_store: array<vec4f>;',
    '@group(0) @binding(1) var<storage, read_write> answers: array<f32>;',
    ...airLaws,
    `@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      let cosine = 0.08 + f32(id.x) * 0.92 / 256.0;
      let side = sqrt(1.0 - cosine * cosine);
      let up = vec3f(0.0, 0.0, 1.0);
      let east = vec3f(1.0, 0.0, 0.0);
      let north = vec3f(0.0, 1.0, 0.0);
      let variance = 0.04;
      let wave = AirWaves(0.0, 0.0, variance, variance, cosine, east, north, east, north, up);
      let reflected = airWaveGlitter(wave, vec3f(-side, 0.0, cosine), vec3f(side, 0.0, cosine), up);
      let unmasked = fresnel(cosine, SEA_INDEX) / (4.0 * cosine * AIR_PI * variance);
      answers[id.x] = reflected / unmasked;
    }`,
  ].join('\n');
  const samples = runNative(code, [new Float32Array(4), new Float32Array(257)], 257);
  expect(samples[0]).toBeGreaterThan(0.55);
  expect(samples[0]).toBeLessThan(0.65);
  expect(samples[256]).toBeCloseTo(1, 6);
  for (let index = 1; index < samples.length; index++) expect(samples[index]!).toBeGreaterThanOrEqual(samples[index - 1]! - 1e-6);
});
