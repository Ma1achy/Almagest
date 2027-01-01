import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import lattice from '../../../../../src/core/random/lattice.wgsl?raw';
import light from '../../../../../src/engine/render/matter/light/leaf.wgsl?raw';
import dress from '../../../../../src/engine/render/matter/dress/leaf.wgsl?raw';
import noise from '../../../../../src/engine/render/matter/dress/noise.wgsl?raw';

it.runIf(able)('keeps the light of a leaf when its veins and spots grow too small to be drawn', () => {
  // the pattern of veins, how many there are, and the share of sick spots: green, ageing and turned leaves
  const leaves = [[1, 5, 0], [1, 9, .24], [1, 9, .4], [1, 9, .59], [2, 3, .24], [3, 6, .24], [4, 5, 0]] as const, PLACES = 60000;
  const marks = light.replace(/^fn rgb_(columns|in_bands).*$/gm, '');
  const out = runNative(`${marks}
${lattice}
${noise}
${dress}
@group(0) @binding(0) var<storage, read> leaves: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let leaf = leaves[id.x / 2u];
  let rgb = mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0);
  var sent = vec3f(0.0); var through = vec3f(0.0); var places = 0.0;
  for (var k = 0u; k < ${PLACES}u; k++) {
    let h = fract(f32(k) * vec3f(0.819172513, 0.671043607, 0.549700478));
    let uv = vec2f(2.0 * h.x - 1.0, h.y);
    if (uv.x * uv.x > 1.0 - (2.0 * h.y - 1.0) * (2.0 * h.y - 1.0)) { continue; }
    let m = leaf_marked(u32(leaf.x), leaf.y, leaf.z, uv, 9.0 * h + floor(f32(k) / 977.0), f32(id.x % 2u));
    sent += leaf_sent(vec3f(0.05, 0.085, 0.03), m, rgb); through += leaf_through(vec3f(0.035, 0.08, 0.015), m, rgb); places += 1.0;
  }
  for (var q = 0u; q < 3u; q++) { result[6u * id.x + q] = sent[q] / places; result[6u * id.x + 3u + q] = through[q] / places; }
}`, [Float32Array.from(leaves.flatMap(leaf => [...leaf, 0])), new Float32Array(12 * leaves.length)], 2 * leaves.length);
  leaves.forEach((leaf, i) => {
    for (let q = 0; q < 6; q++) expect(Math.abs(out[12 * i + q]! / out[12 * i + 6 + q]! - 1), `leaf ${leaf.join()} number ${q}`).toBeLessThan(.01);
  });
});
