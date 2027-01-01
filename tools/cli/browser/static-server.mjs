import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { freePort } from './free-port.mjs';

export const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wgsl': 'text/plain; charset=utf-8',
});

// source: Vite 6 default server.cors (localhost, 127.0.0.1, [::1])
export const LOOPBACK_ORIGIN = /^https?:\/\/(?:(?:[^:]+\.)?localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/;

export function contentTypeFor(filePath) {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

export function parseByteRange(header, size) {
  if (typeof header !== 'string' || !header.trim()) return { ok: false, error: { kind: 'none' } };
  const trimmed = header.trim();
  if (!trimmed.startsWith('bytes=')) return { ok: false, error: { kind: 'ignored' } };
  const spec = trimmed.slice('bytes='.length).trim();
  if (spec.includes(',')) return { ok: false, error: { kind: 'ignored' } };
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match || (!match[1] && !match[2])) return { ok: false, error: { kind: 'unsatisfiable' } };
  if (size <= 0) return { ok: false, error: { kind: 'unsatisfiable' } };
  const [, startText, endText] = match;
  if (!startText) {
    const suffix = Number(endText);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { ok: false, error: { kind: 'unsatisfiable' } };
    return { ok: true, value: { start: Math.max(0, size - suffix), end: size - 1 } };
  }
  const start = Number(startText);
  if (!Number.isSafeInteger(start) || start < 0 || start >= size) return { ok: false, error: { kind: 'unsatisfiable' } };
  if (!endText) return { ok: true, value: { start, end: size - 1 } };
  const rawEnd = Number(endText);
  if (!Number.isSafeInteger(rawEnd) || rawEnd < start) return { ok: false, error: { kind: 'unsatisfiable' } };
  return { ok: true, value: { start, end: Math.min(rawEnd, size - 1) } };
}

function insideRoot(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
}

function resolveRequestPath(root, rawUrl) {
  const rawPath = (rawUrl ?? '/').split('?', 1)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return { ok: false, error: { kind: 'bad-request', status: 400 } };
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    return { ok: false, error: { kind: 'outside-root', status: 403 } };
  }
  const segments = decoded.split('/');
  if (segments.some(segment => segment === '..')) {
    return { ok: false, error: { kind: 'outside-root', status: 403 } };
  }
  const pathname = decoded.endsWith('/') ? decoded + 'index.html' : decoded;
  const candidate = resolve(root, '.' + (pathname.startsWith('/') ? pathname : '/' + pathname));
  if (!insideRoot(root, candidate)) {
    return { ok: false, error: { kind: 'outside-root', status: 403 } };
  }
  if (!existsSync(candidate)) {
    return { ok: false, error: { kind: 'not-found', status: 404 } };
  }
  let realPath, stats;
  try {
    realPath = realpathSync(candidate);
    stats = statSync(realPath);
  } catch {
    return { ok: false, error: { kind: 'not-found', status: 404 } };
  }
  if (!insideRoot(root, realPath)) {
    return { ok: false, error: { kind: 'outside-root', status: 403 } };
  }
  if (stats.isDirectory()) {
    const indexCandidate = join(realPath, 'index.html');
    if (!existsSync(indexCandidate)) {
      return { ok: false, error: { kind: 'not-found', status: 404 } };
    }
    let realIndex, indexStats;
    try {
      realIndex = realpathSync(indexCandidate);
      indexStats = statSync(realIndex);
    } catch {
      return { ok: false, error: { kind: 'not-found', status: 404 } };
    }
    if (!insideRoot(root, realIndex) || !indexStats.isFile()) {
      return { ok: false, error: { kind: 'outside-root', status: 403 } };
    }
    return { ok: true, value: { file: realIndex, size: indexStats.size } };
  }
  if (!stats.isFile()) {
    return { ok: false, error: { kind: 'not-found', status: 404 } };
  }
  return { ok: true, value: { file: realPath, size: stats.size } };
}

function responseHeaders(req, extraHeaders) {
  const headers = {
    'Vary': 'Origin',
    'Cache-Control': 'no-cache',
    ...extraHeaders,
  };
  const origin = req.headers.origin;
  if (typeof origin === 'string' && LOOPBACK_ORIGIN.test(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function createStaticServer(dir, { headers: extraHeaders = {} } = {}) {
  const resolved = resolve(dir);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw Object.assign(Error(`The static folder ${resolved} does not exist.`), { status: 2, kind: 'missing-dir' });
  }
  const root = realpathSync(resolved);
  return createServer((req, res) => {
    const baseHeaders = responseHeaders(req, extraHeaders);
    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') {
      const preflight = {
        ...baseHeaders,
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range',
      };
      res.writeHead(204, preflight);
      res.end();
      return;
    }
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { ...baseHeaders, 'Allow': 'GET, HEAD, OPTIONS', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    const found = resolveRequestPath(root, req.url);
    if (!found.ok) {
      const text = found.error.status === 403 ? 'Forbidden' : found.error.status === 400 ? 'Bad request' : 'Not found';
      res.writeHead(found.error.status, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(method === 'HEAD' ? undefined : text);
      return;
    }
    const { file, size } = found.value;
    const contentType = contentTypeFor(file);
    const range = parseByteRange(req.headers.range, size);
    if (!range.ok && range.error.kind === 'unsatisfiable') {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' });
      res.end();
      return;
    }
    let status = 200;
    let streamOptions;
    const headers = {
      ...baseHeaders,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(size),
    };
    if (range.ok) {
      const { start, end } = range.value;
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
      headers['Content-Length'] = String(end - start + 1);
      streamOptions = { start, end };
    }
    res.writeHead(status, headers);
    if (method === 'HEAD' || size === 0) {
      res.end();
      return;
    }
    const stream = createReadStream(file, streamOptions);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.destroy();
    });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}

export async function serveStatic(dir, { headers = {}, port } = {}) {
  const server = createStaticServer(dir, { headers });
  const chosenPort = port ?? await freePort();
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(chosenPort, '127.0.0.1', () => {
      server.off('error', fail);
      done();
    });
  });
  const address = server.address();
  const boundPort = typeof address === 'object' && address ? address.port : chosenPort;
  const url = `http://127.0.0.1:${boundPort}/`;
  return {
    server,
    url,
    resolvedUrls: { local: [url], network: [] },
    close() {
      return new Promise((done, fail) => {
        server.closeAllConnections?.();
        server.close(error => error ? fail(error) : done());
      });
    },
  };
}
