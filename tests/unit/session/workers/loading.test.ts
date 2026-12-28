import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, type Rollup } from 'vite';
import { expect, it } from 'vitest';
import { workersOnce } from '../../../../tools/build/page/workers-once';

it('loads under 130 kB before the first picture, without the photograph, the steering, the web or the systems', async () => {
  const root = resolve('.'), once = workersOnce(root);
  const result = await build({
    root, configFile: false, logLevel: 'error', plugins: [once()],
    define: { __ALMAGEST_VERSION__: '"0.0.0"', __ALMAGEST_BUILD_SOURCE__: '{"mode":"build","commit":null,"dirty":null}' },
    worker: { format: 'es', plugins: () => [once()] },
    build: { write: false, target: 'es2022', rollupOptions: { input: { main: resolve(root, 'index.html') } } },
  }) as Rollup.RollupOutput;
  const chunks = new Map(result.output.filter(o => o.type === 'chunk').map(o => [o.fileName, o as Rollup.OutputChunk]));
  const first = new Set<Rollup.OutputChunk>();
  const need = (chunk: Rollup.OutputChunk) => {
    if (first.has(chunk)) return;
    first.add(chunk);
    for (const name of chunk.imports) need(chunks.get(name)!);
  };
  for (const chunk of chunks.values()) if (chunk.isEntry) need(chunk);
  const html = result.output.find(o => o.fileName === 'index.html') as Rollup.OutputAsset;
  const gzipBytes = [html.source, ...[...first].map(c => c.code)].reduce((sum, text) => sum + gzipSync(text).byteLength, 0);
  console.log('first load, gzip bytes:', gzipBytes);
  expect(gzipBytes).toBeLessThan(130 * 1024);
  const modules = [...first].flatMap(c => c.moduleIds);
  expect(modules.filter(id => /src\/engine\/(renderer\.ts|photograph|volume\/host|body\/pass)|(?:src\/app\/flight\/hands|src\/app\/flight\/steer)|(?:session\/bare\/web\.ts|session\/flight\/travel\.ts)|session\/plug\/|(?:ui\/engine\.ts|ui\/camera\/digicam\.ts)|src\/engine\/render\/frame\/photograph/.test(id))).toEqual([]);
}, 300000);

it('does not make the first mark wait for the makers of the ground and what stands on it', async () => {
  const root = resolve('.'), once = workersOnce(root);
  const result = await build({
    root, configFile: false, logLevel: 'error', plugins: [once()],
    define: { __ALMAGEST_VERSION__: '"0.0.0"', __ALMAGEST_BUILD_SOURCE__: '{"mode":"build","commit":null,"dirty":null}' },
    worker: { format: 'es', plugins: () => [once()] },
    build: { write: false, target: 'es2022', rollupOptions: { input: { address: resolve(root, 'src/session/workers/address.worker.ts') } } },
  }) as Rollup.RollupOutput;
  const chunks = new Map(result.output.filter(o => o.type === 'chunk').map(o => [o.fileName, o as Rollup.OutputChunk]));
  const first = new Set<Rollup.OutputChunk>();
  const need = (chunk: Rollup.OutputChunk) => {
    if (first.has(chunk)) return;
    first.add(chunk);
    for (const name of chunk.imports) need(chunks.get(name)!);
  };
  for (const chunk of chunks.values()) if (chunk.isEntry) need(chunk);
  const modules = [...first].flatMap(c => Object.entries(c.modules).filter(([, m]) => m.renderedLength).map(([id]) => id));
  expect(modules.length).toBeGreaterThan(50);
  expect(modules.filter(id => /(?:src\/session\/map\/system\.ts|src\/session\/map\/charts\.ts|src\/session\/map\/paths\.ts|src\/session\/map\/names\.ts)$/.test(id))).toEqual([]);
  expect(modules.filter(id => /src\/(makers\/(made|alien|flora|fauna|land|ground)|kinds\/planet\/requests|session\/things\/index|search\/fields?\b)|src\/session\/world-fields\/climate\/fields|src\/session\/world-fields\/minerals\/fields|src\/session\/world-fields\/weather\/fields|src\/session\/things\/crew|src\/ui\/search\/alien-systems|src\/ui\/search\/alien-worlds|src\/ui\/search\/cast-worlds|src\/session\/worlds\/made-stage|src\/session\/worlds\/works-stage|src\/kinds\/made-thing\/presets|src\/engine\/simulate\/life\/fauna\/kind|src\/engine\/simulate\/life\/fauna\/aloft-scenes|src\/engine\/simulate\/life\/fauna\/cast-scenes|src\/engine\/simulate\/life\/fauna\/cast-placed|src\/kinds\/small\/numpy|src\/kinds\/small\/noise|src\/kinds\/small\/view\/z|src\/kinds\/small\/sand/.test(id))).toEqual([]);
}, 300000);
