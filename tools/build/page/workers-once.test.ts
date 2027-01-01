import { mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, type Plugin } from 'vite';
import { afterEach, expect, it } from 'vitest';
import { workersOnce } from './workers-once';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true }); });

const start = (name: string) => `new Worker(new URL('./${name}.ts', import.meta.url), { type: 'module' });\n`;
async function bundled(files: Record<string, string>, once: boolean, page = 'page.ts') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workers-')));
  roots.push(root);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name + '.ts'), text);
  if (page.endsWith('.html')) writeFileSync(join(root, page), '<script type="module" src="./page.ts"></script>');
  const begun: string[] = [], plugin = workersOnce(root), held = { now: 0, most: 0 };
  const count: Plugin = { name: 'count', options({ input }) { begun.push(String(input).slice(root.length + 1)); },
    buildStart() { held.most = Math.max(held.most, ++held.now); }, closeBundle() { held.now--; },
    async load(id) { if (id.endsWith('shared.ts')) await new Promise(done => setTimeout(done, 100)); return null; } };
  await build({ root, configFile: false, logLevel: 'silent', plugins: once ? [plugin()] : [],
    worker: { format: 'es', plugins: () => once ? [count, plugin()] : [count] },
    build: { minify: false, rollupOptions: { input: join(root, page) } } });
  return { order: [...begun], most: held.most, begun: begun.sort(), made: readdirSync(join(root, 'dist/assets')).filter(name => !/^(page|index)/.test(name)).sort() };
}

it('bundles a worker once for all who start it, and makes the same files', async () => {
  const files = { page: "import './left'; import './right';", left: start('a') + start('b'), right: start('shared'),
    a: start('b') + start('shared') + 'self.name = "a";', b: start('shared') + 'self.name = "b";', shared: 'self.name = "shared";' };
  const before = await bundled(files, false), after = await bundled(files, true);
  expect(before.begun.filter(name => name === 'shared.ts').length).toBeGreaterThan(1);
  expect(after.begun).toEqual(['a.ts', 'b.ts', 'shared.ts']);
  expect(after.made).toEqual(before.made);
});

it('holds one bundle at a time: the workers of a page before the page, each after those that it starts', async () => {
  const files = { page: "import './left'; import type { A } from './never'; import('./right');", left: start('a'), right: start('b'), never: start('d') + 'export type A = 1;',
    a: start('b') + 'self.name = "a";', b: start('c') + 'self.name = "b";', c: 'self.name = "c";', d: 'self.name = "d";' };
  const before = await bundled(files, false, 'index.html'), after = await bundled(files, true, 'index.html');
  expect(after.order).toEqual(['c.ts', 'b.ts', 'a.ts']);
  expect(before.most).toBeGreaterThan(1);
  expect(after.most).toBe(1);
  expect(after.made.filter(name => !name.startsWith('right'))).toEqual(before.made.filter(name => !name.startsWith('right')));
});

it('does not hang where a worker starts one that stands behind it in the line of the page', async () => {
  const files = { page: "import './left'; import './right';", left: start('a'), right: start('b') + start('shared'), a: start('shared') + start('b'), b: start('shared'), shared: 'self.name = "shared";' };
  expect((await bundled(files, true)).begun).toEqual(['a.ts', 'b.ts', 'shared.ts']);
});

it('names the workers that start each other in place of waiting for ever', async () => {
  const files = { page: "import './left'; import './right';", left: start('a'), right: start('b'), a: start('b'), b: start('c'), c: start('a') };
  await expect(bundled(files, true)).rejects.toThrow(/start each other.*(a\.ts|b\.ts|c\.ts) -> .*\.ts -> .*\.ts -> /);
});

it('lets a worker start another of itself', async () => {
  expect((await bundled({ page: start('a'), a: start('a') }, true)).begun).toEqual(['a.ts']);
});
