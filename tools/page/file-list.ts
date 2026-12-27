/** Writes the engine's files, with their sizes, into the page: the loading bar counts them (src/app/files.ts). */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gamutTable } from '../../src/engine/gpu/gamut';
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

/** Tables of the films, fetched when one is first used. */
const TABLE = /\/data\/(halation\/[^/]+)\.json$/;

const armImport = '../data/roberts-table.txt?raw';

export function fileList(): Plugin {
  let arms: string, name: string;
  return {
    name: 'file-list', apply: 'build', enforce: 'post',
    async config() {
      const { skyMeans } = await import('./means');
      arms = 'export default ' + JSON.stringify(readFileSync('src/makers/galaxy/physics/data/roberts-table.txt', 'utf8')) + ';';
      name = 'arm-table-' + createHash('sha256').update(arms).digest('hex').slice(0, 16) + '.js';
      const rollupOptions = {
        external: [armImport], makeAbsoluteExternalsRelative: false as const,
        output: { paths: (id: string) => id.endsWith('/data/roberts-table.txt?raw') ? './' + name : id },
      };
      return {
        define: { __ALMAGEST_SKY_MEANS__: JSON.stringify(await skyMeans()) },
        worker: { format: 'es' as const, rollupOptions },
        build: { rollupOptions },
      };
    },
    buildStart() {
      this.emitFile({ type: 'asset', fileName: 'assets/' + name, source: arms });
      for (const name of ['srgb', 'p3']) {
        const source = gamutTable(readFileSync(`public/aces/${name}.bin`));
        this.emitFile({ type: 'asset', fileName: `aces/${name}-table.bin`, source });
      }
    },
    generateBundle(_options, bundle) {
      const all = Object.values(bundle);
      const page = bundle['old.html']?.type === 'asset' ? bundle['old.html'] : bundle['index.html'];
      if (page?.type !== 'asset') return;
      const boot = all.find(f => f.type === 'chunk' && f.moduleIds.some(id => id.endsWith('/src/app/boot.ts')));
      if (!boot) {
        if (page === bundle['index.html'] && all.some(f => f.type === 'chunk' && f.isEntry && f.moduleIds.some(id => id.endsWith('/src/app/bare.ts')))) return;
        this.error('The page has no engine to list');
      }
      const first = new Set<string>(), walk = (file: string) => { const f = bundle[file]; if (first.has(file) || f?.type !== 'chunk') return; first.add(file); f.imports.forEach(walk); };
      walk(boot.fileName);
      first.add('assets/' + name);
      const supplied = new Set<string>();
      const loaded = (file: string) => {
        const f = bundle[file];
        if (supplied.has(file) || f?.type !== 'chunk') return;
        supplied.add(file);
        first.delete(file);
        f.imports.forEach(loaded);
      };
      for (const f of all) if (f.type === 'chunk' && (f.isEntry && f.moduleIds.some(id => id.endsWith('/src/main.ts')) || f.facadeModuleId?.endsWith('/src/app/start.ts'))) loaded(f.fileName);
      const row = (file: string, now: 0 | 1, name: string) => { const f = bundle[file]!, body = Buffer.from(f.type === 'chunk' ? f.code : f.source as string); return [file, body.length, gzipSync(body, { level: 6 }).length, now, name]; };
      const list = [...[...first].map(f => row(f, 1, '')), ...all.flatMap(f => { const name = f.type === 'chunk' && TABLE.exec(f.facadeModuleId ?? f.moduleIds.at(-1) ?? '')?.[1]; return name ? [row(f.fileName, 0, name)] : []; })];
      page.source = String(page.source).replace('</head>', () => `<script type="application/json" id="files">${JSON.stringify(list)}</script>\n  </head>`);
    },
  };
}
