import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const DIRS = ['black-hole', 'planet/land', 'planet/living', 'ring', 'star', 'young-disc'].map(k => `src/kinds/${k}`), names = (code: string) => [...code.replace(/\/\/.*/g, '').matchAll(/^(?:fn|struct|const|override|alias|var(?:<[^>]*>)?)\s+(\w+)/gm)].map(m => m[1]!);
it('has each name once in the files that may stand together', () => {
  const by = new Map<string, string[]>();
  for (const f of DIRS.flatMap(d => (readdirSync(d, { recursive: true }) as string[]).map(f => `${d.slice(4)}/${f}`)).filter(f => f.endsWith('.wgsl') && !f.endsWith('bent-host.wgsl') && f !== 'kinds/young-disc/belts/index.wgsl')) for (const n of new Set(names(readFileSync(`src/${f}`, 'utf8')))) by.set(n, [...by.get(n) ?? [], f]);
  expect(by.size).toBeGreaterThan(500); expect(Object.fromEntries([...by].filter(([, f]) => f.length > 1))).toEqual({});
});
