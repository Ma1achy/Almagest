import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { expect, it } from 'vitest';

const src = resolve(__dirname, '../../../src');
it('is on the screen before the engine: what the page loads first is small and draws nothing in 3D', () => {
  const seen = new Set<string>(), walk = (f: string) => {
    if (seen.has(f)) return; seen.add(f);
    for (const m of readFileSync(f, 'utf8').matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s*)['"](\.[^'"]+)['"]/gm)) { const to = resolve(dirname(f), m[1]!), hit = [to, `${to}.ts`].find(p => existsSync(p) && statSync(p).isFile()); if (hit?.endsWith('.ts')) walk(hit); }
  };
  walk(join(src, 'main.ts'));
  expect([...seen].map(f => relative(src, f)).filter(f => !/^(main|app\/interface|app\/files|app\/progress|ui\/|universe\/det|core\/(browser|messages|build)\.ts)/.test(f))).toEqual([]);
  expect([...seen].reduce((n, f) => n + statSync(f).size, 0)).toBeLessThan(300e3);
});
