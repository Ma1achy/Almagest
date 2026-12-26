import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const at = 'src', read = (f: string) => readFileSync(`${at}/${f}`, 'utf8'), shade = read('kinds/planet/living/shaders/shade.wgsl'), march = read('kinds/planet/shaders/cloud-march.wgsl');
const ENDS = Number(/const CLOUD_ENDS = ([\d.]+);/.exec(shade)![1]);
/** The shader's own lines, run here for one band. */
const veil = (() => {
  const body = /fn cloud_veil\(kept: f32\) -> vec3f \{([\s\S]*?)\n\}/.exec(shade)![1]!.replace(/let /g, 'const ').replace('living.veil.rgb', 'band');
  const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const run = new Function('kept', 'band', 'CLOUD_ENDS', 'mix', 'clamp', 'log', 'exp', 'smoothstep', body) as (...a: unknown[]) => number;
  return (kept: number, band = 1) => run(kept, band, ENDS, (a: number, b: number, t: number) => a + (b - a) * t, (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), Math.log, Math.exp, smoothstep);
})();

it('no sun shines through thick cloud', () => {
  // In the sea at 12 m its disc was a red dot, 3e5 times the cloud's light with a hundred-thousandth of it let through.
  expect(veil(0) * 1e6).toBeLessThan(1e-6);
  expect(veil(1e-5) / 1e-5).toBeCloseTo(1, 3);
});
it('thin cloud lets through what the march says, in every band', () => { for (const kept of [1, 0.9, 0.3, 1e-2, 1e-4]) for (const band of [1, 0.6, 0.001]) expect(veil(kept, band) / kept ** band).toBeCloseTo(1, 6); });
it('deep cloud stays clear to a band that it hardly weakens', () => { expect(veil(0, 1e-4)).toBeGreaterThan(0.99); });
it('goes down without a step', () => { let last = veil(1e-4); for (let x = 1e-4; x > 1e-9; x *= 0.97) { const v = veil(x); expect(v).toBeLessThanOrEqual(last); last = v; } });
it('knows where the march ends, and nothing beside it reads the planes with a floor of its own', () => {
  const q2 = 1 - Number(/const Q2 = 1\.0 - ([\d.]+);/.exec(march)![1]), stop = Number(/tc \* Q2 < ([\d.]+)/.exec(march)![1]);
  expect(ENDS).toBeCloseTo(stop / q2, 1);
  for (const f of ['kinds/planet/living/shaders/shade.wgsl', 'kinds/planet/living/shaders/world.wgsl']) expect(read(f)).not.toMatch(/clamp\((cloud|v)\.a/);
});
