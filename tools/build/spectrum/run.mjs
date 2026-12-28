// Runs a TypeScript tool against the renderer's modules without a browser:
//   node tools/build/spectrum/run.mjs tools/build/spectrum/milky-way.ts <output directory>
import { createServer } from 'vite';
import { resolve } from 'node:path';

const server = await createServer({ envFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const tool = await server.ssrLoadModule(resolve(process.argv[2]));
  await tool.main?.(process.argv.slice(3));
} finally {
  await server.close();
}
