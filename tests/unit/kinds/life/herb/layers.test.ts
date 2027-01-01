import { expect, it } from 'vitest';
import skin from '../../../../../src/kinds/life/herb/skin.wgsl?raw';
import { BANDS } from '../../../../../src/makers/life/flora/sites/wood/floor';
import { able, runNative } from '../../../helpers/native';

const last = BANDS.length - 1, OWNS = 64;
function stood(asks: readonly (readonly [far: number, begins: number, ends: number, own: number])[]): number[] {
  return [...runNative(`@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> told: array<f32>;
${skin}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let x = given[id.x]; told[id.x] = herb_stands(x.x, x.y, x.z, x.w); }`, [Float32Array.from(asks.flat()), new Float32Array(asks.length)], asks.length)];
}

it.runIf(able)('leaves no ground bare where one layer of plants takes over from the nearer one, and seldom shows a plant twice', () => {
  const fars = Array.from({ length: 118 }, (_, i) => 1 + i / 2), owns = Array.from({ length: OWNS }, (_, i) => (i + 0.5) / OWNS);
  const told = stood(fars.flatMap(far => owns.flatMap(own => BANDS.map((b, i) => [far, b.from, i < last ? b.to : 0, own] as const))));
  fars.forEach((far, f) => {
    const all = owns.map((_, o) => BANDS.map((_, i) => told[(f * OWNS + o) * BANDS.length + i]!));
    for (const layers of all) expect(Math.max(...layers), `one layer stands whole at ${far} m`).toBeGreaterThan(0.999);
    expect(all.reduce((sum, layers) => sum + layers.reduce((a, b) => a + b), 0) / OWNS, `cover at ${far} m`).toBeLessThan(1.6);
  });
});
