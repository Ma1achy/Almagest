/** The parts of the body trace may all stand in one text: no two of its files give one name to two things. Twice two lanes had a `giant_…` of their own, and every scene with both was refused. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const DIR = 'src/shaders/photometric/body', names = (code: string) => [...code.replace(/\/\/.*/g, '').matchAll(/^(?:fn|struct|const|override|alias|var(?:<[^>]*>)?)\s+(\w+)/gm)].map(m => m[1]!);
it('has each name once in the files that may stand together', () => {
  const by = new Map<string, string[]>();
  // bent-host.wgsl stands in place of the trace, for a sky bent by a hole. birth/belts.wgsl is a program of its own beside birth/march.wgsl (body/birth/belts.ts, layer.ts): no text has both.
  for (const f of (readdirSync(DIR, { recursive: true }) as string[]).filter(f => f.endsWith('.wgsl') && !f.endsWith('bent-host.wgsl') && f !== 'birth/belts.wgsl')) for (const n of new Set(names(readFileSync(`${DIR}/${f}`, 'utf8')))) by.set(n, [...by.get(n) ?? [], f]);
  // Smoke takes the name of the air's own march and calls that `air_bare` (body/fume.ts withFume).
  expect(by.get('air_on')?.sort()).toEqual(['air.wgsl', 'fume.wgsl']); by.delete('air_on');
  expect(by.size).toBeGreaterThan(500); expect(Object.fromEntries([...by].filter(([, f]) => f.length > 1))).toEqual({});
});
