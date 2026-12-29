/** Writes the engine's files, with their sizes, into the page: the loading bar counts them (src/app/files.ts). */
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

/** Workers the first picture waits for. */
const WORKERS = /(^|\/)catalogue-worker-[\w-]+\.js$/;
/** Tables of the films, fetched when one is first used. */
const TABLE = /\/data\/(halation\/[^/]+)\.json$/;

export function fileList(): Plugin {
  return {
    name: 'file-list', apply: 'build', enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') return;
      const all = Object.values(bundle), boot = all.find(f => f.type === 'chunk' && !!f.facadeModuleId?.endsWith('/src/app/boot.ts'));
      if (!boot) this.error('The page has no engine to list');
      const first = new Set<string>(), walk = (file: string) => { const f = bundle[file]; if (first.has(file) || f?.type !== 'chunk') return; first.add(file); f.imports.forEach(walk); };
      walk(boot.fileName);
      // The page's own script is there already when the list is read.
      for (const f of all) if (f.type === 'chunk' && f.isEntry) first.delete(f.fileName);
      for (const f of all) if (WORKERS.test(f.fileName)) first.add(f.fileName);
      const row = (file: string, now: 0 | 1, name: string) => { const f = bundle[file]!, body = Buffer.from(f.type === 'chunk' ? f.code : f.source as string); return [file, body.length, gzipSync(body, { level: 6 }).length, now, name]; };
      const list = [...[...first].map(f => row(f, 1, '')), ...all.flatMap(f => { const name = f.type === 'chunk' && TABLE.exec(f.facadeModuleId ?? f.moduleIds.at(-1) ?? '')?.[1]; return name ? [row(f.fileName, 0, name)] : []; })];
      page.source = String(page.source).replace('</head>', () => `<script type="application/json" id="files">${JSON.stringify(list)}</script>\n  </head>`);
    },
  };
}
