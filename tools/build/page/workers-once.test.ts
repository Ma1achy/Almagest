import { mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { build, type Plugin } from 'vite';
import { afterEach, expect, it } from 'vitest';
import { workerOrder, workersOnce } from './workers-once';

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

it('keeps of a finished worker its files alone, and nothing that reads back into its bundle', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workers-files-')));
  roots.push(root);
  writeFileSync(join(root, 'page.ts'), start('a'));
  writeFileSync(join(root, 'a.ts'), "import at from './note.txt?url'; self.name = at;");
  writeFileSync(join(root, 'note.txt'), 'note '.repeat(2000));
  const sent: object[] = [], plugin = workersOnce(root);
  const see: Plugin = { name: 'see', enforce: 'pre', generateBundle(_, bundle) { sent.push(...Object.values(bundle).filter(file => file.type === 'asset')); } };
  await build({ root, configFile: false, logLevel: 'silent', plugins: [plugin()], worker: { format: 'es', plugins: () => [see, plugin()] }, build: { rollupOptions: { input: join(root, 'page.ts') } } });
  expect(sent).toHaveLength(1);
  expect(Object.values(Object.getOwnPropertyDescriptors(sent[0]!)).filter(({ get }) => get)).toEqual([]);
  expect(sent[0]).toMatchObject({ name: 'note.txt', type: 'asset' });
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

it('builds every worker one at a time in dependency order before the page loads', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workers-serial-')));
  roots.push(root);
  const files: Record<string, string> = {
    page: "import './left'; import './right'; import workletUrl from './worklet?worker&url'; console.log(workletUrl);",
    left: start('a') + start('b'),
    right: start('shared'),
    a: start('b') + start('shared') + 'self.name = "a";',
    b: start('shared') + 'self.name = "b";',
    shared: 'self.name = "shared";',
    worklet: 'self.name = "worklet";',
    unused: 'self.name = "unused";',
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name + '.ts'), text);

  const events: string[] = [];
  let activeWorkers = 0;
  let peakWorkers = 0;
  const plugin = workersOnce(root);
  const traceWorker = (): Plugin => {
    let name = '';
    return {
      name: 'trace-worker',
      options({ input }) {
        name = String(input).slice(root.length + 1);
        activeWorkers++;
        peakWorkers = Math.max(peakWorkers, activeWorkers);
        events.push('start:' + name);
      },
      async load(id) {
        if (id.endsWith('shared.ts') || id.endsWith('b.ts')) await new Promise(done => setTimeout(done, 40));
        return null;
      },
      closeBundle() {
        activeWorkers--;
        events.push('end:' + name);
      },
    };
  };
  const tracePage: Plugin = {
    name: 'trace-page',
    load(id) {
      if (id === join(root, 'page.ts')) events.push('page-load');
      return null;
    },
  };

  await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [plugin(), tracePage],
    worker: { format: 'es', plugins: () => [traceWorker(), plugin()] },
    build: { minify: false, rollupOptions: { input: join(root, 'page.ts') } },
  });

  const started = events.filter(e => e.startsWith('start:')).map(e => e.slice(6));
  expect(started.sort()).toEqual(['a.ts', 'b.ts', 'shared.ts', 'worklet.ts']);
  expect(peakWorkers).toBe(1);
  expect(activeWorkers).toBe(0);
  expect(events.indexOf('end:shared.ts')).toBeLessThan(events.indexOf('start:b.ts'));
  expect(events.indexOf('end:b.ts')).toBeLessThan(events.indexOf('start:a.ts'));
  expect(events.indexOf('end:shared.ts')).toBeLessThan(events.indexOf('start:a.ts'));
  for (const name of ['a.ts', 'b.ts', 'shared.ts', 'worklet.ts']) {
    expect(events.indexOf('end:' + name)).toBeLessThan(events.indexOf('page-load'));
  }
});

it('orders real Almagest workers from index.html with every dependency before its caller', () => {
  const root = resolve('.');
  const plans = workerOrder([resolve('index.html')], root);
  const keys = plans.map(plan => plan.key);
  const rels = plans.map(plan => relative(root, plan.file) + plan.query);
  expect(new Set(keys).size).toBe(keys.length);
  for (let index = 0; index < plans.length; index++) {
    for (const needed of plans[index]!.needs) {
      expect(keys.indexOf(needed)).toBeGreaterThanOrEqual(0);
      expect(keys.indexOf(needed)).toBeLessThan(index);
    }
  }
  expect(rels).toContain('src/engine/sound/mix/worklet.worker.ts?worker&url');
  expect(rels.indexOf('src/search/distance/far.worker.ts')).toBeLessThan(rels.indexOf('src/search/find/match.worker.ts'));
  expect(rels.indexOf('src/session/workers/crew.worker.ts')).toBeLessThan(rels.indexOf('src/session/workers/address.worker.ts'));
  expect(rels.indexOf('src/search/find/match.worker.ts')).toBeLessThan(rels.indexOf('src/session/workers/address.worker.ts'));
  expect(rels).not.toContain('src/ui/picture/gif.worker.ts');
});
