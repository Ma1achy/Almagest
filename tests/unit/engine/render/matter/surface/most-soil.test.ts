import { expect, it } from 'vitest';
import cover from '../../../../../../src/engine/render/matter/surface/cover.wgsl?raw';
import { able, runNative } from '../../../../helpers/native';

const law = cover.slice(cover.indexOf('fn mostSoil('), cover.indexOf('\n}\n', cover.indexOf('fn mostSoil(')) + 3);

it.runIf(able)('names the first of the soils that lie thickest, also where several lie alike', () => {
  const count = 4096, given = new Float32Array(12 * count), want: number[] = [];
  for (let i = 0; i < count; i++) {
    // source: OURS, few steps of thickness, so that most places have soils that tie
    const own = Array.from({ length: 9 }, (_, k) => Math.floor(((i * 13 + 1) * (k + 2) * 0.7548776662 % 1) * (i % 5 + 2)) / 4);
    given.set(own, 12 * i);
    want.push(own.indexOf(Math.max(...own)));
  }
  const out = runNative(`${law}
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> told: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = given[3u * id.x];
  let b = given[3u * id.x + 1u];
  told[id.x] = f32(mostSoil(array<f32, 9>(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, given[3u * id.x + 2u].x)));
}`, [given, new Float32Array(count)], count);
  expect(Array.from(out)).toEqual(want);
  expect(new Set(want).size).toBe(9);
});
