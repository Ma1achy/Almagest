import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { heatShaders } from '../../../src/engine/volume/heat-shaders';

it('the heat view still finds its places in the shaders, and nothing of it is in the engine itself', () => {
  for (const [file, change] of Object.entries(heatShaders) as [string, (c: string) => string][]) { const c = readFileSync(`src/${file}`, 'utf8'), d = change(c); expect(d, file).not.toBe(c); expect(c).not.toContain('vt_reads'); expect(c).not.toMatch(/\bheat[._]/); }
  expect(readFileSync('src/engine/volume/bindings.ts', 'utf8')).toContain('VT_STATS_BYTES = 48;');
});
