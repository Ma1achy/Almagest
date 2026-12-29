import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { heatShaders } from '../../../tools/measure/heat-hook.mjs';

it('the heat view still finds its places in the shaders, and nothing of it is in the engine itself', () => {
  for (const [file, change] of Object.entries(heatShaders) as [string, (c: string) => string][]) { const c = readFileSync(`src/shaders/photometric/${file}`, 'utf8'), d = change(c); expect(d, file).not.toBe(c); expect(c).not.toContain('vt_reads'); }
  expect(readFileSync('src/photometric/volume/bindings.ts', 'utf8')).toContain('VT_STATS_BYTES = 48;');
});

it('the ray counts find their places in the shaders of the march, and the shipped ones have none', async () => {
  const { rayShaders, WORDS, PLACES, pageHook } = await import('../../../tools/measure/ray-cost-hook.mjs');
  for (const [file, change] of Object.entries(rayShaders)) { const c = readFileSync(`src/shaders/photometric/${file}`, 'utf8'), d = change(c); expect(d, file).not.toBe(c); expect(c).not.toContain('rc['); for (const [, i] of d.matchAll(/rc\[(\d+)u? /g)) expect(Number(i)).toBeLessThan(PLACES * WORDS.length); }
  expect(pageHook).toContain('CRF_COUNT_A');
});
