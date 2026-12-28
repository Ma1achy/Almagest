import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gamutTable } from '../../../src/engine/render/gpu/gamut';
import type { Plugin } from 'vite';
import { skyMeans } from './means';

const armImport = '../data/roberts-table.txt?raw';

export function fileList(): Plugin {
  let arms: string, name: string;
  return {
    name: 'file-list', apply: 'build', enforce: 'post',
    async config() {
      arms = 'export default ' + JSON.stringify(readFileSync('src/makers/galaxy/physics/gas/data/roberts-table.txt', 'utf8')) + ';';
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
      for (const [name, path] of Object.entries({ srgb: 'public/aces/srgb.bin', p3: 'public/aces/p3.bin' })) {
        const table = gamutTable(readFileSync(path));
        if (!table.ok) return this.error(`Invalid ACES LUT length for ${name}. Expected ${table.error.required} bytes, got ${table.error.bytes}.`);
        const source = table.value;
        this.emitFile({ type: 'asset', fileName: `aces/${name}-table.bin`, source });
      }
    },
    generateBundle(_options, bundle) {
      const all = Object.values(bundle);
      if (bundle['index.html']?.type !== 'asset') return;
      if (!all.some(f => f.type === 'chunk' && f.isEntry && f.moduleIds.some(id => id.endsWith('/src/app/main.ts'))))
        this.error('Start index.html from src/app/main.ts');
    },
  };
}
