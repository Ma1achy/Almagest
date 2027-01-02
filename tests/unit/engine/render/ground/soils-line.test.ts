import { expect, it } from 'vitest';
import { lightTold, packCoverShares, roundsAt } from '../../../../../src/engine/render/ground/relief';
import seenSoils from '../../../../../src/engine/render/ground/seen.wgsl?raw';
import passage from '../../../../../src/engine/render/matter/surface/passage.wgsl?raw';
import { able, runNative } from '../../../helpers/native';

// source: land-light.ts, the seas of the Moon and what lies on them, at 0.55 um: highland, titanium-poor and -rich lava, unripe highland, unripe lava
const LIGHT = [.14, .064, .053, .317, .136, 0, 0, 0];
const parts = (word: number) => Array.from({ length: 8 }, (_, k) => (word >>> 4 * k & 15) / 15);
const mean = (shares: readonly number[]) => shares.reduce((sum, share, k) => sum + share * LIGHT[k]!, 0) / shares.reduce((a, b) => a + b, 0);
const told = passage.slice(passage.indexOf('// #place told-begin'), passage.indexOf('// #place told-end')), bytes = LIGHT.map(light => Math.round(255 * light / Math.max(...LIGHT)));
const code = `${seenSoils}
struct Soils { low: vec4f, high: vec4f }
var<private> soilTone: f32;
var<private> soilLights: vec2u = vec2u(${[0, 4].map(from => bytes.slice(from, from + 4).reduce((sum, byte, k) => (sum | byte << 8 * k) >>> 0, 0) + 'u').join(', ')});
fn pageTone(p: u32) -> f32 { return 1.0; }
@group(0) @binding(0) var<storage, read> given: array<Soils>;
@group(0) @binding(1) var<storage, read_write> out: array<vec2f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = 0u;
  let low = given[id.x + 1u].low;
  let high = given[id.x + 1u].high;
  let limit = soils_limit(low, high);
  let seen = Soils(soils_seen(low, limit), soils_seen(high, limit));
  ${told}
  out[id.x] = vec2f((dot(seen.low, given[0].low) + dot(seen.high, given[0].high)) / dot(seen.low + seen.high, vec4f(1.0)), soilTone);
}`;
// what a pixel shows of each mixture, over the light of all its soils: by the soils it shows alone, and with the light that those it leaves out lend
function drawn(mixtures: readonly (readonly number[])[]) {
  const out = runNative(code, [new Float32Array([...LIGHT, ...mixtures.flat()]), new Float32Array(2 * mixtures.length)], mixtures.length);
  return mixtures.map((shares, i) => ({ alone: out[2 * i]! / mean(shares), lent: out[2 * i]! * out[2 * i + 1]! / mean(shares) }));
}
// source: passage.wgsl, the light of each soil is told to the shader in one byte
const BYTE = 1 / 255;
const furthest = (values: readonly number[]) => Math.max(...values.map(value => Math.abs(value - 1)));

it.runIf(able)('draws no line between two texels of which one has a part of a soil that the other lacks', () => {
  const left = parts(packCoverShares([0, 8, 7, 0, 0, 0, 0, 0])), right = parts(packCoverShares([0, 8, 6, 1, 0, 0, 0, 0]));
  const across = drawn(Array.from({ length: 21 }, (_, k) => left.map((share, n) => share + (right[n]! - share) * k / 20)));
  expect(furthest(across.map(({ alone }) => alone)), 'the line this mends').toBeGreaterThan(.1);
  expect(furthest(across.map(({ lent }) => lent))).toBeLessThan(.001 + BYTE);
});

it.runIf(able)('keeps the light of a pixel with more soils than it shows', () => {
  expect(drawn([[3, 4, 3, 2, 3, 0, 0, 0].map(part => part / 15)])[0]!.lent).toBeCloseTo(1, 2);
});

it('lets a soil come in texel by texel where it grows by less than a part', () => {
  const grows = (from: number) => { let have = 0; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const share = (from + x / 16) / 15; have += packCoverShares([1 - share, share], roundsAt(x + 7000, y + 90)) >>> 4 & 15; } return have / 256; };
  for (const from of [0, .25, 2]) expect(grows(from)).toBeCloseTo(from + 15 / 32, 1);
  expect(lightTold(packCoverShares([1, 0], .999), [1, 0])).toBe(1);
});
