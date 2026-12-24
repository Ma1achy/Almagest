// The light a sunlit world throws up to a thing over it (surface/item-light.wgsl, seen_rise): over the day side, the dusk line and the dark side.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import wgsl from '../../../src/engine/surface/item-light.wgsl?raw';

const text = wgsl.match(/fn seen_rise[\s\S]*?\n\}/)![0];
function rises(at: readonly (readonly [number, number])[]): number[] {
  const out = new Float32Array(at.length);
  new WgslExec(new WgslParser().parse(`${text}
@group(0) @binding(0) var<storage, read> at: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { out[id.x] = seen_rise(at[id.x].x, at[id.x].y); }`)).dispatchWorkgroups('main', [at.length, 1, 1], { 0: { 0: new Float32Array(at.flat()), 1: out } });
  return [...out];
}
/** The sum itself: of all ways down from the thing, each by its cosine, how high the sun stands where it meets the ground. What it is off counts by the square of dip, as the light does. */
function summed(mu: number, dip: number, n = 90): number {
  let sum = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const q = Math.sqrt((i + .5) / n), t = Math.asin(q) - Math.asin(dip * q); sum += Math.max(0, mu * Math.cos(t) + Math.sqrt(1 - mu * mu) * Math.sin(t) * Math.cos(2 * Math.PI * (j + .5) / n)); }
  return sum / n / n;
}
describe('the light of the world below', () => {
  it('is the sum over the ground that is seen, from any height, by day, at dusk and by night', () => {
    const at = [1, .999, .99, .94, .8, .5, .2, .02].flatMap(dip => [1, .7, .3, .1, 0, -.05, -.2, -.5, -.9].map(mu => [mu, dip] as const));
    rises(at).forEach((x, i) => expect(at[i]![1] ** 2 * Math.abs(x - summed(...at[i]!)), at[i]!.join()).toBeLessThan(.011));
  });
  it('is on the ground the sun\'s height there, and nowhere jumps', () => {
    const mu = Array.from({ length: 401 }, (_, i) => -1 + i / 200); rises(mu.map(m => [m, 1] as const)).forEach((x, i) => expect(x).toBeCloseTo(Math.max(mu[i]!, 0), 6));
    for (const dip of [.9999, .94, .5]) { const r = rises(mu.map(m => [m, dip] as const)); r.forEach((x, i) => { if (i) { expect(x - r[i - 1]!).toBeGreaterThan(-1e-6); expect(x - r[i - 1]!).toBeLessThan(.0055); } }); }
  });
});
