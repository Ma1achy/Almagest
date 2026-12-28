// Shared by run.mjs and diagnose.mjs: the GPU lock and a static build of the current tree.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const LOCK_STALE_MS = 30 * 60 * 1000;

// ---------------------------------------------------------------- GPU lock (golden.py protocol)

export async function acquireLock(lockPath) {
  const token = `${os.hostname()}:${process.pid}:${process.hrtime.bigint()}`;
  let delay = 500;
  let waited = false;
  for (;;) {
    try {
      fs.mkdirSync(lockPath);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let age = 0;
      try {
        age = Date.now() - fs.statSync(lockPath).mtimeMs;
      } catch {
        continue;
      }
      if (age > LOCK_STALE_MS) {
        console.error(`Breaking stale GPU lock ${lockPath} (${Math.round(age / 60000)} min old)`);
        fs.rmSync(lockPath, { recursive: true, force: true });
        continue;
      }
      if (!waited) {
        console.error(`Waiting for the GPU lock ${lockPath} ...`);
        waited = true;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 30000);
    }
  }
  fs.writeFileSync(
    path.join(lockPath, 'owner.json'),
    JSON.stringify({ token, owner: 'photoreal perf harness', pid: process.pid, acquired_utc: new Date().toISOString() }),
  );
  const release = () => {
    try {
      const held = JSON.parse(fs.readFileSync(path.join(lockPath, 'owner.json'), 'utf8')).token;
      if (held === token) fs.rmSync(lockPath, { recursive: true, force: true });
    } catch {
      // Not ours, or already gone.
    }
  };
  // Staleness is judged by the directory mtime, so a long run keeps it fresh.
  const touch = () => {
    const now = new Date();
    try {
      fs.utimesSync(lockPath, now, now);
    } catch {
      // Released.
    }
  };
  return { release, touch };
}

// ---------------------------------------------------------------- build and serve

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
};

export async function buildAndServe() {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'photoreal-perf-'));
  execFileSync(path.join(PKG, 'node_modules/.bin/vite'), ['build', '--outDir', out, '--emptyOutDir'], {
    cwd: PKG, stdio: ['ignore', 'ignore', 2],
  });
  const server = createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? '/').split('?', 1)[0]);
    if (rel === '/favicon.ico') {
      res.writeHead(204).end();
      return;
    }
    const file = path.join(out, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(out) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    }).end(fs.readFileSync(file));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(out, { recursive: true, force: true });
    },
  };
}
