// Mist over the picture (surface/mist.ts, mist.wgsl), its shader's own functions run by the wgsl_reflect interpreter.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../../src/engine/surface/mist.wgsl?raw';
import { MIST_ROW, MOST_MIST, mistRowCode, mistRows, mistsOf, type Mist } from '../../../src/engine/surface/mist';
import type { Seen } from '../../../src/engine/items';
import { HOLM, isles } from '../../../src/ground/isles/isles';
import { fallsOf, puffsOf } from '../../../src/ground/isles/growth';

const thing = (mists: readonly Mist[], at = [0, 0, -500], key = 'a') => ({ at, axes: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], entry: { key, kind: { mist: () => mists }, item: { data: null } } }) as unknown as Seen;
const functions = mistWgsl.slice(mistWgsl.indexOf('const MIST_FALL_STEPS'), mistWgsl.indexOf('struct Walked'));
/** Loss at points of the body's own axes. */
function loss(m: Mist, points: number[][]): number[] {
  const list = mistsOf([thing([m])]), rows = mistRows(list, () => 0, () => 1), out = new Float32Array(points.length), at = new Float32Array(points.flatMap(p => [...p, 0]));
  new WgslExec(new WgslParser().parse(`struct MistNow { count: u32, top: u32, rows: u32, seconds: f32 }
@group(0) @binding(0) var<storage, read> pool: array<u32>;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@group(0) @binding(3) var<uniform> mist_now: MistNow;
${mistRowCode()}
${functions}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = mist_loss(mist_read(0u), at[id.x].xyz, 4u); }`)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: rows, 1: at, 2: out, 3: new Float32Array([0, 0, 0, 100]) } });
  return [...out];
}
const big = isles(HOLM, -6000, -6000, 6000, 6000, 12)[0]!, falls = fallsOf(HOLM, big, [2, 1]), puffs = puffsOf(big, 9, [2, 1]);

it('a large piece has five falls from its rim and cloud round it, a splinter neither', () => {
  expect(falls.length).toBe(5); expect(puffs.length).toBe(13);
  for (const f of falls) if (f.is === 'fall') { expect(f.at[2]).toBeGreaterThan(200); expect(f.high).toBeLessThan(f.at[2]); expect(Math.hypot(...f.out)).toBeCloseTo(1, 6); }
  expect(puffsOf({ ...big, R: 20 }, 9, [2, 1])).toEqual([]);
});
it('a fall is dense at its lip, thins to mist, and ends inside the box that is walked', () => {
  const f = falls[0]!; if (f.is !== 'fall') throw new Error();
  // The way out is followed first, then the body is cut across there: at the lip it is a sheet a hand thick.
  const across = (h: number) => {
    const reach = 4 + 0.5 * h, line = Array.from({ length: 1200 }, (_, i) => [(i / 1199 - 0.2) * 2 * reach, 0.13 * f.half, -h]), a = loss(f, line), x = line[a.indexOf(Math.max(...a))]![0]!, w = 0.4 + 0.12 * h, wide = f.half + 0.25 * h;
    const l = loss(f, Array.from({ length: 1600 }, (_, i) => [x + ((i % 40) / 39 - 0.5) * 2 * w, (Math.floor(i / 40) / 39 - 0.5) * 2 * wide, -h]));
    return { most: Math.max(...l), wide: 2 * wide * l.filter(v => v > 1e-3).length / 1600 };
  };
  const near = across(4), mid = across(0.3 * f.high), foot = across(0.97 * f.high);
  console.log('m across', (2 * f.half).toFixed(1), 'falls', f.high.toFixed(0), 'm; loss a metre at 4 m', near.most.toFixed(2), 'a third down', mid.most.toFixed(3), 'at the foot', foot.most.toFixed(5));
  expect(near.most).toBeGreaterThan(5 * mid.most); expect(mid.most).toBeGreaterThan(0.001); expect(foot.most).toBeLessThan(mid.most);
  expect(Math.max(...loss(f, [[0, 0, 1], [0, 0, -f.high - 1], [300, 300, -20]]))).toBe(0);
}, 60000);
it('a puff has body in its middle and none at its skin', () => {
  const p = puffs[0]!; if (p.is !== 'puff') throw new Error();
  const inner = loss(p, Array.from({ length: 200 }, (_, i) => p.half.map((h, k) => 0.5 * h * (((i * [0.618, 0.755, 0.57][k]!) % 1) - 0.5)))), skin = loss(p, [[p.half[0], 0, 0], [0, p.half[1] * 1.01, 0], [0, 0, -p.half[2]]]);
  expect(inner.reduce((a, x) => a + x, 0) / 200).toBeGreaterThan(0.2 * p.loss); expect(Math.max(...inner)).toBeLessThanOrEqual(p.loss * 1.0001); expect(Math.max(...skin)).toBe(0);
});
it('keeps the largest, near first, and fades the last of a full list', () => {
  const many = Array.from({ length: 90 }, (_, i) => thing([puffs[0]!], [0, 0, -3000 * 1.02 ** i], `k${i}`)), list = mistsOf(many);
  expect(list.length).toBe(MOST_MIST); for (let i = 1; i < list.length; i++) expect(Math.hypot(...list[i]!.mid)).toBeGreaterThanOrEqual(Math.hypot(...list[i - 1]!.mid));
  expect(list[0]!.held).toBe(1); expect(list[MOST_MIST - 1]!.held).toBeLessThan(0.1); expect(mistRows(list, () => 0, () => 1).length).toBe(MOST_MIST * MIST_ROW.words); expect(mistsOf([])).toEqual([]);
});
