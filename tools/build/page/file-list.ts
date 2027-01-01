import { readFileSync } from 'node:fs';
import { gamutTable } from '../../../src/engine/render/gpu/gamut';
import type { Plugin } from 'vite';
import { skyMeans } from './means';

export function fileList(): Plugin {
  return {
    name: 'file-list', apply: 'build', enforce: 'post',
    async config() {
      return {
        define: { __ALMAGEST_SKY_MEANS__: JSON.stringify(await skyMeans()) },
      };
    },
    buildStart() {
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
