import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript
import { KEPT_PORTS, freePort } from '../../tools/free-port.mjs';

const root = resolve(__dirname, '../..');

describe('ports of the tools', () => {
  it('asks again when the system offers a kept port', async () => {
    const offers = [5173, 4173, 60001];
    expect(await freePort(async () => offers.shift()!)).toBe(60001);
  });

  it('is the port vite then listens on', async () => {
    const port = await freePort();
    const server = await createServer({ root: join(root, 'tools'), configFile: false, envFile: false, logLevel: 'silent', optimizeDeps: { noDiscovery: true },
      server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null } });
    try {
      await server.listen();
      expect(KEPT_PORTS).not.toContain(port);
      expect(server.resolvedUrls!.local[0]).toBe(`http://127.0.0.1:${port}/`);
    } finally { await server.close(); }
  });

  // The page's own command line waits on the port it was asked for, where the next command looks for it.
  const ASKED = 'page/command.mjs';
  it('is used by every tool that serves with vite', () => {
    const wrong: string[] = [];
    for (const dir of ['tools', 'tests', 'scripts']) {
      let files: string[] = [];
      try { files = readdirSync(join(root, dir), { recursive: true }) as string[]; } catch { continue; }
      for (const f of files) {
        if (!/\.(mjs|js|ts)$/.test(f) || f.includes('node_modules')) continue;
        const code = readFileSync(join(root, dir, f), 'utf8');
        const serves = /from 'vite'|import\('vite'\)/.test(code) && /\b(createServer|preview)\(/.test(code) && /\.listen\(\)|\bpreview\(/.test(code);
        if (serves && (/port:\s*0\b/.test(code) || !/port: await freePort\(\), strictPort: true/.test(code)) && !f.endsWith('free-port.test.ts') && f !== ASKED) wrong.push(join(dir, f));
      }
    }
    expect(wrong).toEqual([]);
  });
});
