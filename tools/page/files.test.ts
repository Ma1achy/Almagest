import { it, expect } from 'vitest';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fileList } from './file-list';
import { CUBE_BYTES } from '../../src/engine/gpu/gamut';

it('counts the first requests once and ships only the gamut rows used by the page', async () => {
  const { build } = await import('vite');
  const commit = '12345678'.repeat(5);
  await build({ configFile: false, envFile: false, logLevel: 'error',
    define: { __ALMAGEST_VERSION__: JSON.stringify('0.1.0'), __ALMAGEST_BUILD_SOURCE__: JSON.stringify({ mode: 'build', commit, dirty: false }) },
    build: { write: false, target: 'es2022', rollupOptions: { input: { main: 'index.html', headless: 'headless.html' } } },
    plugins: [fileList(), { name: 'measure', enforce: 'post', generateBundle(_, bundle) {
      const names = Object.keys(bundle);
      const bytes = (name: string) => {
        const f = bundle[name]!;
        return Buffer.from(f.type === 'chunk' ? f.code : f.source as string);
      };
      const page = bytes('index.html').toString();
      const list: [string, number, number, number][] = JSON.parse(page.match(/<script type="application\/json" id="files">([^<]+)/)![1]!);
      const when = new Map<string, string>();
      const walk = (name: string, stage: string) => {
        if (when.has(name)) return;
        when.set(name, stage);
        const f = bundle[name]!;
        if (f.type === 'chunk') f.imports.forEach(k => walk(k, stage));
      };
      for (const name of names.filter(n => n === 'index.html' || /\/main-|\.css$/.test(n))) walk(name, 'page');
      for (const name of names.filter(n => /\/(start|catalogue-worker)-/.test(n))) walk(name, 'early');
      for (const [name, raw, gzip, now] of list) if (now) {
        expect(when.has(name)).toBe(false);
        expect([bytes(name).length, gzipSync(bytes(name)).length]).toEqual([raw, gzip]);
        when.set(name, 'before boot');
      }
      for (const name of names.filter(n => /\/(arm-table|lod-worker|near-groups-worker|pn-worker|worker)-|table.bin$/.test(n)))
        walk(name, 'on demand');
      const short = (n: string) => n.replace('assets/', '').replace(/-(?:[\w-]{8}|[a-f0-9]{16})\.js$/, '');
      const rows = [...when].map(([n, phase]) => {
        const f = bundle[n]!, body = bytes(n);
        const uses = f.type === 'chunk' ? f.imports.map(short) : n.endsWith('.js') ? [...body.toString().matchAll(/from\s*["']\.\/([^"']+)/g)].map(m => short(m[1]!)) : [];
        return { phase, name: short(n), bytes: body.length, gzip: gzipSync(body).length, uses: uses.join(', ') };
      });
      console.table(rows.filter(r => r.name !== 'worker'));
      const pageBytes = rows.filter(r => r.phase === 'page').reduce((n, r) => n + r.bytes, 0);
      console.log('page bytes', pageBytes);
      expect(pageBytes).toBeLessThan(300000);
      expect(names.filter(n => n.includes('/arm-table-'))).toHaveLength(1);
      const catalogue = bytes(names.find(n => n.includes('/catalogue-worker-'))!);
      expect(catalogue.includes(commit)).toBe(true);
      const shared = names.find(n => n.includes('/arm-table-'))!.slice(7);
      for (const prefix of ['catalogue-worker', 'lod-worker', 'renderer-session']) {
        const code = bytes(names.find(n => n.includes('/' + prefix + '-'))!);
        expect(code.includes('./' + shared), prefix + ' ' + code.toString().slice(0, 180)).toBe(true);
      }
      for (const name of ['srgb', 'p3']) {
        const source = readFileSync('public/aces/' + name + '.bin');
        expect(bytes('aces/' + name + '-table.bin').equals(source.subarray(CUBE_BYTES))).toBe(true);
        console.log(name, 'original', source.length, gzipSync(source).length);
      }
    }}] });
}, 900000);
