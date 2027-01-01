import { expect, it } from 'vitest';
import cover from '../../../../../src/engine/render/crowds/cover.wgsl?raw';
import { able, runNative } from '../../../helpers/native';

const PLACES = 4096, SAMPLES = 4;
// source: OURS, a part is asked at places a pixel of 0.3 m apart, 64 to a row
const told = (line: string) => [...runNative(`@group(0) @binding(0) var<storage, read> given: array<u32>;
@group(0) @binding(1) var<storage, read_write> told: array<f32>;
${cover}
fn masked(share: f32, lot: f32, at: u32, look: u32) -> u32 {
  let word = cover_word(share, lot);
  return cover_mask(word, cover_start(word, 0.3 * vec2f(f32(at % 64u), f32(at / 64u)), 0.3, look), ${SAMPLES}u);
}
fn part(mask: u32) -> f32 { return f32((mask & 1u) + ((mask >> 1u) & 1u) + ((mask >> 2u) & 1u) + (mask >> 3u)) / ${SAMPLES}.0; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = given[id.x]; told[id.x] = ${line}; }`, [Uint32Array.from({ length: PLACES }, (_, i) => i), new Float32Array(PLACES)], PLACES)];
const mean = (of: readonly number[]) => of.reduce((a, b) => a + b, 0) / of.length;

it.runIf(able)('a part covers its share of its places, and one without a share covers all', () => {
  for (const share of [0.25, 0.35, 0.5, 0.8]) expect(mean(told(`part(masked(${share}, 0.37, i, 0u))`)), `${share}`).toBeCloseTo(share, 1.7);
  expect(mean(told('part(masked(1.0, 0.37, i, 0u))'))).toBe(1);
});
it.runIf(able)('two parts one behind the other cover what two that know nothing of each other do, also where their lots lie near each other', () => {
  for (const other of [0.38, 0.371, 0.87]) expect(mean(told(`part(masked(0.5, 0.366, i, 0u) | masked(0.5, ${other}, i, 0u))`)), `${other}`).toBeCloseTo(0.75, 1.5);
});
it.runIf(able)('eight looks at one place give its share, by four samples each and by one', () => {
  for (const share of [0.25, 0.35]) {
    for (const sum of told(Array.from({ length: 8 }, (_, look) => `part(masked(${share}, 0.37, i, ${look}u))`).join(' + '))) expect(Math.abs(sum / 8 - share)).toBeLessThan(0.07);
    for (const sum of told(Array.from({ length: 8 }, (_, look) => `f32(masked(${share}, 0.37, i, ${look}u) & 1u)`).join(' + '))) expect(Math.abs(sum / 8 - share)).toBeLessThan(0.16);
  }
});
// source: crowds/passing.wgsl on the planet head, a part that passes in shows where the rank of a pixel lies under its share
it.runIf(able)('a part half passed and half covering shows a quarter', () => {
  expect(mean(told('part(masked(0.5, 0.37, i, 0u)) * f32(fract(0.7548777 * f32(i % 64u) + 0.5698403 * f32(i / 64u)) < 0.5)'))).toBeCloseTo(0.25, 1.7);
});
