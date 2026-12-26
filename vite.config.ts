import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { commands } from './tools/page/commands';
import { hot } from './tools/page/hot';
import { fileList } from './tools/page/file-list';
import { workersOnce } from './tools/page/workers-once';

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
  plugins: [fileList(), hot(), commands(), once()],
  define: {
    __ALMAGEST_VERSION__: JSON.stringify(
      (JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }).version,
    ),
    __ALMAGEST_BUILD_SOURCE__: JSON.stringify(
      command === 'build' ? { mode: 'build', ...buildSource() } : { mode: 'development' },
    ),
  },
  test: { testTimeout: 60000 },
  server: {
    port: 5178,
  },
  // A worker loads what is seldom asked of it only then.
  worker: { format: 'es', plugins: () => [once()] },
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      // The app, and the headless entry the batch tools drive (one RendererSession, no UI).
      input: {
        bare: fileURLToPath(new URL('bare.html', import.meta.url)),
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        headless: fileURLToPath(new URL('headless.html', import.meta.url)),
      },
    },
  },
}));
