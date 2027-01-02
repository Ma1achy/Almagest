import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, createLogger, type Plugin } from 'vite';
import { afterEach, expect, it } from 'vitest';
import viteConfig from '../../../vite.config';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

interface MapProbe {
  readonly plugin: string;
  readonly isWorker: boolean;
  readonly mappings: string;
  readonly hasSourcesContent: boolean;
}

function spyEsbuildMaps(probes: MapProbe[]): Plugin {
  let isWorker = false;
  return {
    name: 'spy-esbuild-maps',
    configResolved(config) {
      isWorker = config.isWorker;
    },
    options(opts) {
      const plugins = (Array.isArray(opts.plugins) ? opts.plugins : []).flat(Infinity) as Plugin[];
      for (const target of ['vite:esbuild', 'vite:esbuild-transpile'] as const) {
        const plugin = plugins.find(item => item && typeof item === 'object' && item.name === target);
        if (!plugin) continue;
        const hookName = target === 'vite:esbuild' ? 'transform' : 'renderChunk';
        const raw = plugin[hookName];
        if (!raw) continue;
        const original = typeof raw === 'function' ? raw : raw.handler;
        const wrapped = async function (this: unknown, ...args: unknown[]) {
          const result = await (original as (...input: unknown[]) => Promise<unknown>).apply(this, args);
          if (result && typeof result === 'object' && 'map' in result) {
            const map = (result as { map?: { mappings?: string; sourcesContent?: unknown[] } | null }).map;
            probes.push({
              plugin: target,
              isWorker,
              mappings: map?.mappings ?? '',
              hasSourcesContent: Array.isArray(map?.sourcesContent) && map.sourcesContent.length > 0,
            });
          }
          return result;
        };
        if (typeof raw === 'function') (plugin as Record<string, unknown>)[hookName] = wrapped;
        else raw.handler = wrapped as typeof raw.handler;
      }
    },
  };
}

async function runTinyBuild(esbuildOption: Record<string, unknown> | undefined, reportCompressedSize: boolean | undefined) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vite-settings-')));
  roots.push(root);
  writeFileSync(join(root, 'job.ts'), 'export const value: number = 42;\nself.postMessage(value);\n');
  writeFileSync(join(root, 'entry.ts'), "export const answer: number = 1 + 2;\nnew Worker(new URL('./job.ts', import.meta.url), { type: 'module' });\n");
  const probes: MapProbe[] = [];
  const messages: string[] = [];
  const logger = createLogger('info');
  logger.info = message => { messages.push(message); };
  logger.warn = () => {};
  await build({
    root,
    configFile: false,
    customLogger: logger,
    esbuild: esbuildOption,
    plugins: [spyEsbuildMaps(probes)],
    worker: { format: 'es', plugins: () => [spyEsbuildMaps(probes)] },
    build: {
      target: 'es2022',
      reportCompressedSize,
      rollupOptions: { input: join(root, 'entry.ts') },
    },
  });
  return { probes, messages };
}

it('disables hidden esbuild sourcemaps and gzip size reporting in vite.config.ts and Vite honors both', async () => {
  const configured = viteConfig({ command: 'build', mode: 'production' });
  expect(configured.esbuild).toMatchObject({ sourcemap: false });
  expect(configured.build?.reportCompressedSize).toBe(false);

  const baseline = await runTinyBuild(undefined, true);
  expect(baseline.probes.some(probe => probe.plugin === 'vite:esbuild' && !probe.isWorker && probe.mappings.length > 0 && probe.hasSourcesContent)).toBe(true);
  expect(baseline.probes.some(probe => probe.plugin === 'vite:esbuild' && probe.isWorker && probe.mappings.length > 0)).toBe(true);
  expect(baseline.probes.some(probe => probe.plugin === 'vite:esbuild-transpile' && probe.mappings.length > 0)).toBe(true);
  expect(baseline.messages.some(line => line.includes('gzip:'))).toBe(true);

  const applied = await runTinyBuild(
    configured.esbuild === false ? undefined : configured.esbuild,
    configured.build?.reportCompressedSize,
  );
  expect(applied.probes.some(probe => probe.plugin === 'vite:esbuild' && !probe.isWorker)).toBe(true);
  expect(applied.probes.some(probe => probe.plugin === 'vite:esbuild' && probe.isWorker)).toBe(true);
  expect(applied.probes.some(probe => probe.plugin === 'vite:esbuild-transpile')).toBe(true);
  expect(applied.probes.every(probe => probe.mappings === '' && !probe.hasSourcesContent)).toBe(true);
  expect(applied.messages.some(line => line.includes('gzip:') || line.includes('computing gzip size'))).toBe(false);
});

it('emits JSON tables as JSON.parse strings instead of expanded object syntax and has no named JSON imports', async () => {
  const configured = viteConfig({ command: 'build', mode: 'production' });
  expect(configured.json).toEqual({ namedExports: false, stringify: true });

  const namedJsonImports: string[] = [];
  for (const entry of readdirSync(resolve('src'), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:ts|mts|mjs)$/.test(entry.name)) continue;
    const text = readFileSync(join(entry.parentPath, entry.name), 'utf8');
    if (/^\s*(?:import|export)\s+\{[^}]+\}\s+from\s+['"][^'"]+\.json['"]/m.test(text)) {
      namedJsonImports.push(join(entry.parentPath, entry.name));
    }
  }
  expect(namedJsonImports).toEqual([]);

  const buildJsonChunk = async (jsonOption: { namedExports?: boolean; stringify?: boolean | 'auto' } | undefined) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'vite-json-')));
    roots.push(root);
    const table = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`entry_${index}`, { index, values: [index, index + 1, index + 2] }]));
    writeFileSync(join(root, 'table.json'), JSON.stringify(table, null, 2));
    writeFileSync(join(root, 'entry.ts'), "import table from './table.json';\nconsole.log(table);\n");
    let chunkCode = '';
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      json: jsonOption,
      build: { write: false, minify: false, reportCompressedSize: false, rollupOptions: { input: join(root, 'entry.ts') } },
      plugins: [{
        name: 'capture-json',
        generateBundle(_, bundle) {
          for (const item of Object.values(bundle)) {
            if (item.type === 'chunk') chunkCode += item.code;
          }
        },
      }],
    });
    return { chunkCode, table };
  };

  const baseline = await buildJsonChunk(undefined);
  expect(baseline.chunkCode).toContain('entry_0');
  expect(baseline.chunkCode).not.toContain('JSON.parse(');

  const stringified = await buildJsonChunk(configured.json);
  expect(stringified.chunkCode).toContain('JSON.parse(');
  expect(stringified.chunkCode).not.toContain('const entry_0 =');
});
