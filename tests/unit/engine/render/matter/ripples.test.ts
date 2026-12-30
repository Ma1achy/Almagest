import { expect, it } from 'vitest';
import { crest, wave, WAVE_SAMPLE } from '../../../../../src/makers/land/terrain/patterns/lib';
import { matterCode } from '../../../../../src/engine/render/matter/compose';
import { able, runNative } from '../../../helpers/native';

it.runIf(able)('matches terrain wave phases, interference strength and asymmetric crests in both directions', () => {
  const code = matterCode(undefined, new Set(['grains']), { extras: false, mixed: false }) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec2f(f32(id.x % 16u), f32(id.x / 16u)) - 8.0) * 0.5;
  let w = bedWave(p, 4u, 1.0);
  result[id.x] = vec4f(w.z, w.w, bedCrest(w.z).y, w.x);
}`;
  const values = runNative(code, [new Uint32Array(4), new Float32Array(1024)], 256);
  let phaseRad = 0, coherence = 0, profile = 0, slope = 0;
  for (let i = 0; i < 256; i++) {
    const x = (i % 16 - 8) / 2, y = (Math.floor(i / 16) - 8) / 2;
    const phaseAt = (at: number) => wave(at, y, 1, 0, .1, 4, .8);
    const phase = phaseAt(x);
    const delta = phase - values[4 * i]!;
    phaseRad = Math.max(phaseRad, Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))));
    coherence = Math.max(coherence, Math.abs(WAVE_SAMPLE.a - values[4 * i + 1]!));
    profile = Math.max(profile, Math.abs(crest(phase, .55) - values[4 * i + 2]!));
    const h = 1e-6, change = phaseAt(x + h) - phaseAt(x - h);
    const derivative = Math.atan2(Math.sin(change), Math.cos(change)) / (4 * Math.PI * h);
    slope = Math.max(slope, Math.abs(derivative - values[4 * i + 3]!));
  }
  expect(phaseRad).toBeLessThan(1e-4);
  expect(coherence).toBeLessThan(1e-5);
  expect(profile).toBeLessThan(1e-4);
  expect(slope).toBeLessThan(1e-3);
});
