import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { fileList, type BuildRecord } from './tools/build/page/file-list';
import { lawPlugin } from './tools/build/page/laws';
import { workerPlugs } from './tools/build/page/worker-plugs';
import { workersOnce } from './tools/build/page/workers-once';

function buildSource(): { commit: string | null; dirty: boolean | null } {
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  try {
    return { commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain').length > 0 };
  } catch {
    return { commit: null, dirty: null };
  }
}

const once = workersOnce(fileURLToPath(new URL('.', import.meta.url)));
const plugsForWorker = workerPlugs();

export default defineConfig(({ command }) => {
  const buildRecord: BuildRecord | undefined = command === 'build' ? { mode: 'build', ...buildSource() } : undefined;
  return {
    // GitHub Pages serves the build under /<repo>/; CI sets PHOTOREAL_BASE.
    base: process.env.PHOTOREAL_BASE ?? '/',
    plugins: [fileList(buildRecord), lawPlugin(fileURLToPath(new URL('.', import.meta.url))), once()],
    define: {
      __ALMAGEST_VERSION__: JSON.stringify(
        (JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }).version,
      ),
      __ALMAGEST_BUILD_SOURCE__: JSON.stringify(buildRecord ?? { mode: 'development' }),
    },
    esbuild: { sourcemap: false },
    json: { namedExports: false, stringify: true },
    test: { testTimeout: 600000, hookTimeout: 600000, globalSetup: ['./tools/measure/suite/local.mjs'], setupFiles: ['./tools/measure/suite/interpreter.mjs', './tools/measure/suite/catalogue.ts'] },
    server: {
      port: 5178,
    },
    // A worker loads what is seldom asked of it only then.
    worker: { format: 'es', plugins: () => [once(), plugsForWorker()] },
    build: {
      outDir: 'dist',
      target: 'es2022',
      reportCompressedSize: false,
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL('index.html', import.meta.url)),
        },
      },
    },
  };
});
