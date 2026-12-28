import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const DIRS = ['src/kinds/cosmos/black-hole', 'src/kinds/land/planet/land', 'src/kinds/land/planet/living', 'src/kinds/cosmos/ring', 'src/kinds/cosmos/star', 'src/kinds/cosmos/planet-forming-disc'], names = (code: string) => [...code.replace(/\/\/.*/g, '').matchAll(/^(?:fn|struct|const|override|alias|var(?:<[^>]*>)?)\s+(\w+)/gm)].map(m => m[1]!);
it('has each name once in the files that may stand together', () => {
  const by = new Map<string, string[]>();
  for (const f of DIRS.flatMap(d => (readdirSync(d, { recursive: true }) as string[]).map(f => `${d.slice(4)}/${f}`)).filter(f => f.endsWith('.wgsl') && !f.endsWith('bent-host.wgsl') && f !== 'kinds/cosmos/planet-forming-disc/belts/index.wgsl')) for (const n of new Set(names(readFileSync(`src/${f}`, 'utf8')))) by.set(n, [...by.get(n) ?? [], f]);
  expect(by.size).toBeGreaterThan(500); expect(Object.fromEntries([...by].filter(([, f]) => f.length > 1))).toEqual({});
});
