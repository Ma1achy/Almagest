import { mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, type Plugin } from 'vite';
import { afterEach, expect, it } from 'vitest';
import { workersOnce } from './workers-once';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true }); });

const start = (name: string) => `new Worker(new URL('./${name}.ts', import.meta.url), { type: 'module' });\n`;
async function bundled(files: Record<string, string>, once: boolean) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workers-')));
  roots.push(root);
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name + '.ts'), text);
  const begun: string[] = [], plugin = workersOnce(root);
  const count: Plugin = { name: 'count', options({ input }) { begun.push(String(input).slice(root.length + 1)); },
    // Long enough for everyone else who names this worker to come to it.
    async load(id) { if (id.endsWith('shared.ts')) await new Promise(done => setTimeout(done, 100)); return null; } };
  await build({ root, configFile: false, logLevel: 'silent', plugins: once ? [plugin()] : [],
    worker: { format: 'es', plugins: () => once ? [count, plugin()] : [count] },
    build: { minify: false, rollupOptions: { input: join(root, 'page.ts') } } });
  return { begun: begun.sort(), made: readdirSync(join(root, 'dist/assets')).filter(name => !name.startsWith('page')).sort() };
}

it('bundles a worker once for all who start it, and makes the same files', async () => {
  const files = { page: "import './left'; import './right';", left: start('a') + start('b'), right: start('shared'),
    a: start('b') + start('shared') + 'self.name = "a";', b: start('shared') + 'self.name = "b";', shared: 'self.name = "shared";' };
  const before = await bundled(files, false), after = await bundled(files, true);
  expect(before.begun.filter(name => name === 'shared.ts').length).toBeGreaterThan(1);
  expect(after.begun).toEqual(['a.ts', 'b.ts', 'shared.ts']);
  expect(after.made).toEqual(before.made);
});

it('does not hang where a worker starts one that stands behind it in the line of the page', async () => {
  const files = { page: "import './left'; import './right';", left: start('a'), right: start('b') + start('shared'), a: start('shared') + start('b'), b: start('shared'), shared: 'self.name = "shared";' };
  expect((await bundled(files, true)).begun).toEqual(['a.ts', 'b.ts', 'shared.ts']);
});

it('names the workers that start each other in place of waiting for ever', async () => {
  const files = { page: "import './left'; import './right';", left: start('a'), right: start('b'), a: start('b'), b: start('c'), c: start('a') };
  await expect(bundled(files, true)).rejects.toThrow(/start each other.*(a\.ts|b\.ts|c\.ts) -> .*\.ts -> .*\.ts -> /);
}, 20000);

it('lets a worker start another of itself', async () => {
  expect((await bundled({ page: start('a'), a: start('a') }, true)).begun).toEqual(['a.ts']);
});
