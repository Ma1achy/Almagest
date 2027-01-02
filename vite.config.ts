import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { fileList } from './tools/build/page/file-list';
import { lawPlugin } from './tools/build/page/laws';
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

export default defineConfig(({ command }) => ({
  // GitHub Pages serves the build under /<repo>/; CI sets PHOTOREAL_BASE.
  base: process.env.PHOTOREAL_BASE ?? '/',
  plugins: [fileList(), lawPlugin(fileURLToPath(new URL('.', import.meta.url))), once()],
  define: {
    __ALMAGEST_VERSION__: JSON.stringify(
      (JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }).version,
    ),
    __ALMAGEST_BUILD_SOURCE__: JSON.stringify(
      command === 'build' ? { mode: 'build', ...buildSource() } : { mode: 'development' },
    ),
  },
  test: { testTimeout: 600000, hookTimeout: 600000, globalSetup: ['./tools/measure/suite/local.mjs'], setupFiles: ['./tools/measure/suite/interpreter.mjs', './tools/measure/suite/catalogue.ts'] },
  server: {
    port: 5178,
  },
  // A worker loads what is seldom asked of it only then.
  worker: { format: 'es', plugins: () => [once()] },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
      },
    },
  },
}));
