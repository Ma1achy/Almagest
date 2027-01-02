import { it, expect } from 'vitest';
import { gzipSync } from 'node:zlib';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileList } from './file-list';
import { forbiddenWorkerModules, workerPlugs } from './worker-plugs';
import { workerReachableModules, workersOnce } from './workers-once';
import { CUBE_BYTES } from '../../../src/engine/render/gpu/gamut';
import viteConfig from '../../../vite.config';

it('builds index.html from bare.ts without old.html, shares the arm table, and ships only the gamut rows used', async () => {
  const { build } = await import('vite');
  const root = resolve('.'), once = workersOnce(root), plugsForWorker = workerPlugs();
  const configured = viteConfig({ command: 'serve', mode: 'production' });
  const inputs = Object.values(configured.build!.rollupOptions!.input as Record<string, string>).map(p => p.split('/').pop());
  expect(inputs.sort()).toEqual(['index.html']);
  const commit = '12345678'.repeat(5);
  const workerViolations: Record<string, string[]> = {};
  const checkWorkerBundle = () => {
    let entry = '';
    return {
      name: 'check-worker-bundle',
      options({ input }: { input?: unknown }) { entry = typeof input === 'string' ? relative(root, input).split(sep).join('/') : ''; },
      generateBundle(_: unknown, bundle: Record<string, { type: string; moduleIds?: string[] }>) {
        if (!entry) return;
        const relIds = Object.values(bundle)
          .flatMap(item => item.type === 'chunk' ? item.moduleIds ?? [] : [])
          .filter(id => id.startsWith(root))
          .map(id => relative(root, id).split(sep).join('/'));
        const forbidden = forbiddenWorkerModules(entry, relIds);
        if (forbidden.length) workerViolations[entry] = forbidden;
      },
    };
  };
  await build({ configFile: false, envFile: false, logLevel: 'error',
    esbuild: configured.esbuild,
    define: { __ALMAGEST_VERSION__: JSON.stringify('0.1.0'), __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'build', commit, dirty: false }) },
    worker: { format: 'es', plugins: () => [once(), plugsForWorker(), checkWorkerBundle()] },
    build: { write: false, target: 'es2022', reportCompressedSize: configured.build?.reportCompressedSize, rollupOptions: { input: configured.build!.rollupOptions!.input } },
    plugins: [once(), fileList(), { name: 'measure', enforce: 'post', generateBundle(_, bundle) {
      expect(workerViolations).toEqual({});
      const names = Object.keys(bundle);
      const bytes = (name: string) => {
        const f = bundle[name]!;
        return Buffer.from(f.type === 'chunk' ? f.code : f.source as string);
      };
      expect(names).toContain('index.html');
      expect(names).not.toContain('old.html');
      expect(names).not.toContain('bare.html');
      const page = bytes('index.html').toString();
      expect(page).toContain('viewport-fit=cover');
      expect(page).toContain('assetRetry');
      const entries = Object.values(bundle).filter(f => f.type === 'chunk' && f.isEntry);
      const mainEntry = entries.find(f => f.name === 'main')!;
      expect(mainEntry.moduleIds.some(id => id.endsWith('/src/app/main.ts'))).toBe(true);
      expect(mainEntry.moduleIds.some(id => id.endsWith('/src/main.ts'))).toBe(false);
      expect(Object.values(bundle).some(f => f.type === 'chunk' && f.moduleIds.some(id => id.endsWith('/src/app/boot.ts')))).toBe(false);
      const when = new Map<string, string>();
      const walk = (name: string, stage: string) => {
        if (when.has(name)) return;
        when.set(name, stage);
        const f = bundle[name]!;
        if (f.type === 'chunk') f.imports.forEach(k => walk(k, stage));
      };
      for (const name of names.filter(n => n === 'index.html' || n === mainEntry.fileName)) walk(name, 'page');
      const stamp = Object.values(bundle).find(f => f.type === 'chunk' && f.moduleIds.some(id => id.endsWith('/src/app/measure/capture/screen-stamp.dev.ts')));
      expect(stamp?.type === 'chunk' && stamp.isDynamicEntry).toBe(true);
      expect(when.has(stamp!.fileName)).toBe(false);
      const rows = [...when.keys()].map(n => ({ name: n, bytes: bytes(n).length, gzip: gzipSync(bytes(n)).length }));
      console.table(rows);
      const pageBytes = rows.reduce((n, r) => n + r.bytes, 0);
      const pageGzipBytes = rows.reduce((n, r) => n + r.gzip, 0);
      console.log('page bytes', pageBytes, 'gzip', pageGzipBytes);
      expect(pageGzipBytes).toBeLessThan(150 * 1024);
      const tables = names.filter(n => n.includes('/roberts-table-'));
      expect(tables, 'one table of spiral arms, which is no code').toHaveLength(1);
      expect(tables[0]).toMatch(/\.txt$/);
      expect(names.filter(name => name.endsWith('.html'))).toEqual(['index.html']);
      expect(names.some(name => name.includes('/address.worker-'))).toBe(true);
      expect(names.some(name => name.includes('/crew.worker-'))).toBe(true);
      expect(names.some(name => name.endsWith('.js') && bytes(name).includes(commit))).toBe(true);
      const users = names.filter(name => name.endsWith('.js') && bytes(name).includes(tables[0]!.slice('assets/'.length)));
      expect(users.length).toBeGreaterThan(1);
      for (const name of ['srgb', 'p3']) {
        const source = readFileSync('public/aces/' + name + '.bin');
        expect(bytes('aces/' + name + '-table.bin').equals(source.subarray(CUBE_BYTES))).toBe(true);
        console.log(name, 'original', source.length, gzipSync(source).length);
      }
    }}] });
}, 900000);

it('rejects a built index.html that does not start bare.ts', () => {
  const plugin = fileList();
  const generateBundle = typeof plugin.generateBundle === 'function' ? plugin.generateBundle : plugin.generateBundle!.handler;
  const errors: string[] = [];
  const context = { error(message: string): never { errors.push(message); throw new Error(message); } };
  expect(() => generateBundle.call(context as never, {} as never, {
    'index.html': { type: 'asset', fileName: 'index.html', source: '<html></head></html>' } as never,
    'assets/other.js': { type: 'chunk', fileName: 'assets/other.js', isEntry: true, name: 'main', moduleIds: ['/src/other.ts'], imports: [], code: '' } as never,
  }, false)).toThrow('Start index.html from src/app/main.ts');
  expect(errors).toEqual(['Start index.html from src/app/main.ts']);
});

it('keeps picture hosts, verbs, doctors, and dev files out of worker builds while keeping them on the page', async () => {
  const { build } = await import('vite');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'worker-plugs-')));
  try {
    mkdirSync(join(root, 'src/session/workers'), { recursive: true });
    mkdirSync(join(root, 'src/kinds/demo'), { recursive: true });
    writeFileSync(join(root, 'src/kinds/demo/jobs.ts'), 'export const jobTag = "JOB_CODE_PRESENT";\n');
    writeFileSync(join(root, 'src/kinds/demo/picture.gpu.ts'), 'export const gpuTag = "GPU_HOST_LEAKED";\n');
    writeFileSync(join(root, 'src/kinds/demo/verb.dev.ts'), 'export const devTag = "DEV_VERB_LEAKED";\n');
    writeFileSync(join(root, 'src/kinds/demo/doctor.ts'), 'export const docTag = "DOCTOR_LEAKED";\n');
    writeFileSync(join(root, 'src/kinds/demo/world.ts'), 'export const worldTag = "WORLD_LEAKED";\n');
    writeFileSync(join(root, 'src/kinds/demo/plug.ts'), [
      'export default {',
      "  id: 'demo', name: 'Demo', ticket: 'demo', reads: [],",
      "  jobs: () => import('./jobs'),",
      "  picture: { host: 'body', open: () => import('./picture.gpu') },",
      "  world: { open: () => import('./world') },",
      "  doctor: () => import('./doctor'),",
      "  verbs: [{ name: 'demo', help: '', example: '', answer: () => import('./verb.dev') }],",
      '};',
    ].join('\n'));
    writeFileSync(join(root, 'src/session/workers/crew.worker.ts'), [
      "import plug from '../../kinds/demo/plug';",
      'self.postMessage(Object.keys(plug));',
    ].join('\n'));
    writeFileSync(join(root, 'src/page.ts'), [
      "import plug from './kinds/demo/plug';",
      "new Worker(new URL('./session/workers/crew.worker.ts', import.meta.url), { type: 'module' });",
      'console.log(plug.picture, plug.verbs, plug.doctor, plug.world);',
    ].join('\n'));

    const configured = viteConfig({ command: 'build', mode: 'production' });
    const workerModules = new Map<string, string[]>();
    const mainModules: string[] = [];
    const baseWorkerPlugins = configured.worker?.plugins;
    const resolveWorkerPlugins = () => {
      const list = typeof baseWorkerPlugins === 'function' ? baseWorkerPlugins() : [];
      return list.filter(item => item && typeof item === 'object' && 'name' in item && item.name !== 'workers-once');
    };
    const recordWorker = () => {
      let entry = '';
      return {
        name: 'record-worker',
        options({ input }: { input?: unknown }) { entry = typeof input === 'string' ? input : ''; },
        generateBundle(_: unknown, bundle: Record<string, { type: string; moduleIds?: string[] }>) {
          const ids = Object.values(bundle).flatMap(chunk => chunk.type === 'chunk' ? chunk.moduleIds ?? [] : []);
          workerModules.set(entry, ids);
        },
      };
    };

    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      esbuild: configured.esbuild,
      worker: { format: 'es', plugins: () => [...resolveWorkerPlugins(), recordWorker()] },
      build: { write: false, minify: false, reportCompressedSize: false, rollupOptions: { input: join(root, 'src/page.ts') } },
      plugins: [{
        name: 'record-main',
        generateBundle(_, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type === 'chunk') mainModules.push(...chunk.moduleIds);
          }
        },
      }],
    });

    const crewEntry = [...workerModules.keys()].find(file => file.endsWith('/src/session/workers/crew.worker.ts'));
    expect(crewEntry).toBeDefined();
    const crewIds = workerModules.get(crewEntry!) ?? [];
    expect(crewIds.some(id => id.endsWith('/src/kinds/demo/jobs.ts'))).toBe(true);
    expect(crewIds.some(id => id.endsWith('/src/kinds/demo/picture.gpu.ts'))).toBe(false);
    expect(crewIds.some(id => id.endsWith('/src/kinds/demo/verb.dev.ts'))).toBe(false);
    expect(crewIds.some(id => id.endsWith('/src/kinds/demo/doctor.ts'))).toBe(false);
    expect(crewIds.some(id => id.endsWith('/src/kinds/demo/world.ts'))).toBe(false);

    expect(mainModules.some(id => id.endsWith('/src/kinds/demo/picture.gpu.ts'))).toBe(true);
    expect(mainModules.some(id => id.endsWith('/src/kinds/demo/verb.dev.ts'))).toBe(true);
    expect(mainModules.some(id => id.endsWith('/src/kinds/demo/doctor.ts'))).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('forbids picture hosts, verbs, doctors, and leaked dev files in real crew, address, and match worker graphs', () => {
  const root = resolve('.');
  expect(forbiddenWorkerModules('src/session/workers/crew.worker.ts', [
    'src/engine/render/motion/pass.gpu.ts',
    'src/session/agent-tools/visit.dev.ts',
    'src/session/waters/doctor.ts',
    'src/search/find/match.worker.ts',
  ])).toEqual([
    'src/engine/render/motion/pass.gpu.ts',
    'src/search/find/match.worker.ts',
    'src/session/agent-tools/visit.dev.ts',
    'src/session/waters/doctor.ts',
  ]);
  for (const worker of [
    'src/session/workers/crew.worker.ts',
    'src/session/workers/address.worker.ts',
    'src/search/find/match.worker.ts',
  ]) {
    const { files, spawnedWorkers } = workerReachableModules(worker, root);
    expect(forbiddenWorkerModules(worker, [...files, ...spawnedWorkers]), worker).toEqual([]);
  }
});

it('lets a worker hold the files of its own folder, and the two of the developer what they are named with, but no picture and no doctor', () => {
  const archive = 'src/app/storage/work/archive.worker.ts', apart = 'src/ui/agent/apart.worker.ts', field = 'src/ui/field/grid/field.worker.ts';
  expect(forbiddenWorkerModules(archive, [archive, 'src/app/storage/work/index.ts'])).toEqual([]);
  expect(forbiddenWorkerModules(archive, ['src/app/storage/changes.ts', 'src/ui/verbs.mjs'])).toEqual(['src/app/storage/changes.ts', 'src/ui/verbs.mjs']);
  expect(forbiddenWorkerModules(apart, [apart, 'src/session/agent-tools/why.dev.ts', 'src/session/surface/readings.dev.ts'])).toEqual([]);
  expect(forbiddenWorkerModules(field, [field, 'src/ui/field/grid/sample.dev.ts', 'src/ui/verbs.mjs'])).toEqual([]);
  expect(forbiddenWorkerModules(field, ['src/session/agent-tools/why.dev.ts'])).toEqual(['src/session/agent-tools/why.dev.ts']);
  for (const worker of [apart, field]) expect(forbiddenWorkerModules(worker, ['src/app/main.ts', 'src/engine/render/waters/pass.gpu.ts', 'src/session/waters/doctor.ts']), worker).toHaveLength(3);
});
