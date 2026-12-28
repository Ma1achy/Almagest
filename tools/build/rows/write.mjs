// Writes the constants of every declared table into the shaders that read it: node tools/build/rows/write.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '../../..');
const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(process.env.TMPDIR ?? tmpdir(), `vite-write-${process.pid}`),
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
try {
  const { blocks } = await server.ssrLoadModule('/tools/build/rows/blocks.ts'), { withRows } = await server.ssrLoadModule('/src/core/memory/table.ts');
  for (const [file, ...tables] of blocks) {
    const was = readFileSync(join(root, file), 'utf8'), is = tables.reduce(withRows, was);
    if (is !== was) writeFileSync(join(root, file), is);
    console.log(`${is === was ? 'as it was' : 'written  '} ${file}`);
  }
} finally { await server.close(); }
