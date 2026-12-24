// The survey tests derive expected counts from this checkout's catalogue.
// A shared preview port or a stale dist can serve a different population.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { freePort } from './free-port.mjs';
import { mayStart } from './gpu-safe/guard.mjs';

export default async function startPreview() {
  mayStart(); // these tests draw on the graphics chip
  const outDir = await mkdtemp(join(tmpdir(), 'almagest-preview-'));
  const config = {
    configLoader: 'runner',
    logLevel: 'error',
    // A test-only module on the same origin as the viewer. Never shipped by vite build.
    plugins: [{
      name: 'psf-bench',
      buildStart() {
        this.emitFile({ type: 'chunk', id: join(process.cwd(), 'tests/psf/bench.ts'),
          fileName: 'psf-bench.js', preserveSignature: 'strict' });
      },
    }],
    build: { outDir, sourcemap: false },
  };
  let server;
  const cleanup = async () => {
    try {
      await server?.close();
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  };
  try {
    await build(config);
    server = await preview({ ...config, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true } });
    process.env.ALMAGEST_TEST_URL = server.resolvedUrls.local[0];
    return cleanup;
  } catch (error) {
    await cleanup();
    throw error;
  }
}
