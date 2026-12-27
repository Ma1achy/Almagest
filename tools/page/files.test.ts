import { it, expect } from 'vitest';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileList } from './file-list';
import { workersOnce } from './workers-once';
import { CUBE_BYTES } from '../../src/engine/gpu/gamut';
import viteConfig from '../../vite.config';

it('builds index.html from bare.ts without old.html, shares the arm table, and ships only the gamut rows used', async () => {
  const { build } = await import('vite');
  const root = resolve('.'), once = workersOnce(root);
  const configured = viteConfig({ command: 'build', mode: 'production' });
  const inputs = Object.values(configured.build!.rollupOptions!.input as Record<string, string>).map(p => p.split('/').pop());
  expect(inputs.sort()).toEqual(['headless.html', 'index.html']);
  const commit = '12345678'.repeat(5);
  await build({ configFile: false, envFile: false, logLevel: 'error',
    define: { __ALMAGEST_VERSION__: JSON.stringify('0.1.0'), __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'build', commit, dirty: false }) },
    worker: { format: 'es', plugins: () => [once()] },
    build: { write: false, target: 'es2022', rollupOptions: { input: { main: 'index.html', headless: 'headless.html' } } },
    plugins: [once(), fileList(), { name: 'measure', enforce: 'post', generateBundle(_, bundle) {
      const names = Object.keys(bundle);
      const bytes = (name: string) => {
        const f = bundle[name]!;
        return Buffer.from(f.type === 'chunk' ? f.code : f.source as string);
      };
      expect(names).toContain('index.html');
      expect(names).toContain('headless.html');
      expect(names).not.toContain('old.html');
      expect(names).not.toContain('bare.html');
      const page = bytes('index.html').toString();
      expect(page).toContain('viewport-fit=cover');
      expect(page).toContain('assetRetry');
      const entries = Object.values(bundle).filter(f => f.type === 'chunk' && f.isEntry);
      const mainEntry = entries.find(f => f.name === 'main')!;
      expect(mainEntry.moduleIds.some(id => id.endsWith('/src/app/bare.ts'))).toBe(true);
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
      const rows = [...when.keys()].map(n => ({ name: n, bytes: bytes(n).length, gzip: gzipSync(bytes(n)).length }));
      console.table(rows);
      const pageBytes = rows.reduce((n, r) => n + r.bytes, 0);
      const pageGzipBytes = rows.reduce((n, r) => n + r.gzip, 0);
      console.log('page bytes', pageBytes, 'gzip', pageGzipBytes);
      expect(pageGzipBytes).toBeLessThan(150 * 1024);
      expect(names.filter(n => n.includes('/arm-table-'))).toHaveLength(1);
      const catalogue = bytes(names.find(n => n.includes('/catalogue-worker-'))!);
      expect(catalogue.includes(commit)).toBe(true);
      const shared = names.find(n => n.includes('/arm-table-'))!.slice(7);
      const armUser = Object.values(bundle).find(f => f.type === 'chunk' && f.moduleIds.some(id => id.endsWith('/src/makers/galaxy/physics/gas/arm-response.ts')))!;
      expect(armUser).toBeDefined();
      for (const target of [
        names.find(n => n.includes('/catalogue-worker-'))!,
        names.find(n => n.includes('/lod-worker-'))!,
        armUser.fileName,
      ]) {
        const code = bytes(target);
        expect(code.includes('./' + shared), target + ' ' + code.toString().slice(0, 180)).toBe(true);
      }
      for (const name of ['srgb', 'p3']) {
        const source = readFileSync('public/aces/' + name + '.bin');
        expect(bytes('aces/' + name + '-table.bin').equals(source.subarray(CUBE_BYTES))).toBe(true);
        console.log(name, 'original', source.length, gzipSync(source).length);
      }
    }}] });
}, 900000);

it('rejects a built index.html that starts neither bare.ts nor boot.ts', () => {
  const plugin = fileList();
  const generateBundle = typeof plugin.generateBundle === 'function' ? plugin.generateBundle : plugin.generateBundle!.handler;
  const errors: string[] = [];
  const context = { error(message: string): never { errors.push(message); throw new Error(message); } };
  expect(() => generateBundle.call(context as never, {} as never, {
    'index.html': { type: 'asset', fileName: 'index.html', source: '<html></head></html>' } as never,
    'assets/other.js': { type: 'chunk', fileName: 'assets/other.js', isEntry: true, name: 'main', moduleIds: ['/src/other.ts'], imports: [], code: '' } as never,
  }, false)).toThrow('The page has no engine to list');
  expect(errors).toEqual(['The page has no engine to list']);
});
