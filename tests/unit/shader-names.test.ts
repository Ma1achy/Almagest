/** The parts of the body trace may all stand in one text: no two of its files give one name to two things. Twice two lanes had a `giant_…` of their own, and every scene with both was refused. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const DIRS = ['src/engine/body/shaders', ...['black-hole', 'planet/land', 'planet/living', 'ring', 'star', 'young-disc'].map(k => `src/kinds/${k}/shaders`)], names = (code: string) => [...code.replace(/\/\/.*/g, '').matchAll(/^(?:fn|struct|const|override|alias|var(?:<[^>]*>)?)\s+(\w+)/gm)].map(m => m[1]!);
it('has each name once in the files that may stand together', () => {
  const by = new Map<string, string[]>();
  // bent-host.wgsl stands in place of the trace, for a sky bent by a hole. kinds/young-disc/shaders/belts.wgsl is a program of its own beside kinds/young-disc/shaders/march.wgsl (kinds/young-disc/belts.ts, layer.ts): no text has both.
  for (const f of DIRS.flatMap(d => (readdirSync(d, { recursive: true }) as string[]).map(f => `${d.slice(4)}/${f}`)).filter(f => f.endsWith('.wgsl') && !f.endsWith('bent-host.wgsl') && f !== 'kinds/young-disc/shaders/belts.wgsl')) for (const n of new Set(names(readFileSync(`src/${f}`, 'utf8')))) by.set(n, [...by.get(n) ?? [], f]);
  // Smoke takes the name of the air's own march and calls that `air_bare` (engine/body/fume.ts withFume).
  expect(by.get('air_on')?.sort()).toEqual(['engine/body/shaders/air.wgsl', 'engine/body/shaders/fume.wgsl']); by.delete('air_on');
  expect(by.size).toBeGreaterThan(500); expect(Object.fromEntries([...by].filter(([, f]) => f.length > 1))).toEqual({});
});
