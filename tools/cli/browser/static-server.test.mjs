import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Duplex } from 'node:stream';
import { afterEach, expect, it } from 'vitest';
import { KEPT_PORTS } from './free-port.mjs';
import { createStaticServer, parseByteRange, serveStatic } from './static-server.mjs';

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixture() {
  const top = mkdtempSync(join(tmpdir(), 'static-server-'));
  dirs.push(top);
  const root = join(top, 'built');
  const outside = join(top, 'secret.txt');
  mkdirSync(join(root, 'assets'), { recursive: true });
  mkdirSync(join(root, 'empty-dir'), { recursive: true });
  writeFileSync(outside, 'secret-outside');
  writeFileSync(join(root, 'index.html'), '<!doctype html><html><body>Almagest</body></html>');
  writeFileSync(join(root, 'assets/main.js'), 'export const answer = 42;\n');
  writeFileSync(join(root, 'assets/core.wasm'), Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
  writeFileSync(join(root, 'build-source.json'), '{"mode":"build","commit":"0123456789abcdef0123456789abcdef01234567","dirty":false}\n');
  writeFileSync(join(root, 'assets/tile.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  writeFileSync(join(root, 'assets/font.woff2'), Buffer.from('wOF2abcd'));
  writeFileSync(join(root, 'assets/data.bin'), Buffer.from('0123456789'));
  writeFileSync(join(root, 'assets/empty.bin'), Buffer.alloc(0));
  writeFileSync(join(root, '..allowed.txt'), 'inside');
  symlinkSync(outside, join(root, 'escape-link.txt'));
  return { top, root, outside };
}

function sendHttp(server, method, path, headers = {}) {
  return new Promise((done, fail) => {
    const chunks = [];
    const socket = new Duplex({
      read() {},
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    });
    socket.remoteAddress = '127.0.0.1';
    socket.setTimeout = () => socket;
    socket.on('error', fail);
    socket.on('finish', () => {
      const raw = Buffer.concat(chunks);
      const split = raw.indexOf('\r\n\r\n');
      const head = raw.subarray(0, split).toString('latin1').split('\r\n');
      const [, statusText] = head[0].split(' ');
      const responseHeaders = {};
      for (const line of head.slice(1)) {
        const at = line.indexOf(':');
        responseHeaders[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
      }
      done({ status: Number(statusText), headers: responseHeaders, body: raw.subarray(split + 4) });
    });
    server.emit('connection', socket);
    const headerLines = Object.entries({ Host: '127.0.0.1', Connection: 'close', ...headers })
      .map(([key, value]) => `${key}: ${value}`)
      .join('\r\n');
    socket.push(`${method} ${path} HTTP/1.1\r\n${headerLines}\r\n\r\n`);
  });
}

it('binds to 127.0.0.1 on a free port outside Vite defaults and closes cleanly', async () => {
  const { root } = fixture();
  const running = await serveStatic(root);
  try {
    const parsed = new URL(running.url);
    expect(parsed.hostname).toBe('127.0.0.1');
    expect(Number(parsed.port)).toBeGreaterThan(0);
    expect(KEPT_PORTS).not.toContain(Number(parsed.port));
    expect(running.resolvedUrls.local).toEqual([running.url]);
  } finally {
    await running.close();
  }
});

it('serves index.html and right content types for js, wasm, json, png, woff2 and binary files', async () => {
  const { root } = fixture();
  const server = createStaticServer(root);
  const cases = [
    ['/?menu=0&tools=1', 'text/html; charset=utf-8', 'Almagest'],
    ['/assets/main.js', 'text/javascript; charset=utf-8', 'answer = 42'],
    ['/assets/core.wasm', 'application/wasm', null],
    ['/build-source.json', 'application/json; charset=utf-8', '"mode":"build"'],
    ['/assets/tile.png', 'image/png', null],
    ['/assets/font.woff2', 'font/woff2', 'wOF2abcd'],
    ['/assets/data.bin', 'application/octet-stream', '0123456789'],
    ['/..allowed.txt', 'text/plain; charset=utf-8', 'inside'],
  ];
  for (const [path, type, expectedText] of cases) {
    const res = await sendHttp(server, 'GET', path);
    expect(res.status, path).toBe(200);
    expect(res.headers['content-type'], path).toBe(type);
    expect(res.headers['accept-ranges'], path).toBe('bytes');
    expect(res.headers['cache-control'], path).toBe('no-cache');
    expect(res.headers['vary'], path).toBe('Origin');
    if (expectedText !== null) expect(res.body.toString('utf8'), path).toContain(expectedText);
  }
});

it('serves byte ranges, suffix ranges, HEAD requests, and 416 for unsatisfiable ranges', async () => {
  const { root } = fixture();
  const server = createStaticServer(root);

  const partial = await sendHttp(server, 'GET', '/assets/data.bin', { Range: 'bytes=2-5' });
  expect(partial.status).toBe(206);
  expect(partial.headers['content-range']).toBe('bytes 2-5/10');
  expect(partial.headers['content-length']).toBe('4');
  expect(partial.body.toString('utf8')).toBe('2345');

  const openEnd = await sendHttp(server, 'GET', '/assets/data.bin', { Range: 'bytes=7-' });
  expect(openEnd.status).toBe(206);
  expect(openEnd.headers['content-range']).toBe('bytes 7-9/10');
  expect(openEnd.body.toString('utf8')).toBe('789');

  const suffix = await sendHttp(server, 'GET', '/assets/data.bin', { Range: 'bytes=-3' });
  expect(suffix.status).toBe(206);
  expect(suffix.headers['content-range']).toBe('bytes 7-9/10');
  expect(suffix.body.toString('utf8')).toBe('789');

  const clamped = await sendHttp(server, 'GET', '/assets/data.bin', { Range: 'bytes=8-999' });
  expect(clamped.status).toBe(206);
  expect(clamped.headers['content-range']).toBe('bytes 8-9/10');
  expect(clamped.body.toString('utf8')).toBe('89');

  const head = await sendHttp(server, 'HEAD', '/assets/data.bin', { Range: 'bytes=0-3' });
  expect(head.status).toBe(206);
  expect(head.headers['content-length']).toBe('4');
  expect(head.body.length).toBe(0);

  const pastEnd = await sendHttp(server, 'GET', '/assets/data.bin', { Range: 'bytes=10-12' });
  expect(pastEnd.status).toBe(416);
  expect(pastEnd.headers['content-range']).toBe('bytes */10');

  const emptyRange = await sendHttp(server, 'GET', '/assets/empty.bin', { Range: 'bytes=0-0' });
  expect(emptyRange.status).toBe(416);
  expect(emptyRange.headers['content-range']).toBe('bytes */0');

  expect(parseByteRange('bytes=5-2', 10)).toEqual({ ok: false, error: { kind: 'unsatisfiable' } });
});

it('sends loopback cross-origin headers matching Vite and forwards extra headers', async () => {
  const { root } = fixture();
  const server = createStaticServer(root, {
    headers: { 'Cross-Origin-Resource-Policy': 'same-origin' },
  });

  const loopback = await sendHttp(server, 'GET', '/index.html', { Origin: 'http://127.0.0.1:5178' });
  expect(loopback.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5178');
  expect(loopback.headers['vary']).toBe('Origin');
  expect(loopback.headers['cross-origin-resource-policy']).toBe('same-origin');

  const foreign = await sendHttp(server, 'GET', '/index.html', { Origin: 'https://example.invalid' });
  expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  expect(foreign.headers['vary']).toBe('Origin');

  const preflight = await sendHttp(server, 'OPTIONS', '/assets/data.bin', { Origin: 'http://localhost:5178' });
  expect(preflight.status).toBe(204);
  expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:5178');
  expect(preflight.headers['access-control-allow-headers']).toBe('Range');
});

it('returns 404 for missing files and refuses paths outside the folder with 403', async () => {
  const { root } = fixture();
  const server = createStaticServer(root);

  expect((await sendHttp(server, 'GET', '/missing.js')).status).toBe(404);
  expect((await sendHttp(server, 'GET', '/empty-dir')).status).toBe(404);
  expect((await sendHttp(server, 'POST', '/index.html')).status).toBe(405);
  expect((await sendHttp(server, 'GET', '/%E0%A4%A')).status).toBe(400);

  for (const escapePath of ['/../secret.txt', '/%2e%2e/secret.txt', '/assets/../../secret.txt', '/assets/..\\..\\secret.txt', '/escape-link.txt']) {
    const res = await sendHttp(server, 'GET', escapePath);
    expect(res.status, escapePath).toBe(403);
    expect(res.body.toString('utf8'), escapePath).not.toContain('secret-outside');
  }
});
