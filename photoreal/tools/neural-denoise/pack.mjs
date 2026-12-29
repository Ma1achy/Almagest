// Clip files: 'RTD1', header length, JSON header, then arrays, each byte-planed
// and deflated. Written to a temporary name and renamed, so a file that exists is whole;
// the header carries a checksum of the rest. dataset.py reads them.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';

export const sha = (x, n = 16) => createHash('sha256').update(x).digest('hex').slice(0, n);

/** Float to half, rounding to nearest. */
export function half(a) {
  const f = new Float32Array(1), u = new Uint32Array(f.buffer), o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    f[0] = Math.min(Math.max(a[i], -65504), 65504);
    const s = (u[0] >>> 16) & 0x8000, e = ((u[0] >>> 23) & 255) - 112, m = u[0] & 0x7fffff;
    if (e <= 0) o[i] = s | Math.round(Math.abs(f[0]) * 16777216);
    else o[i] = s + (((e << 23) | m) + 4096 >>> 13);
  }
  return o;
}
/** Keep 13 bits of mantissa: far below the noise, and it packs well. */
export function trim(a) {
  const u = new Uint32Array(a.buffer, a.byteOffset, a.length), o = new Uint32Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = (u[i] + 512) & 0xfffffc00;
  return new Float32Array(o.buffer);
}
function planes(a) {
  const n = a.BYTES_PER_ELEMENT, u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o = new Uint8Array(u.length);
  for (let b = 0, at = 0; b < n; b++) for (let i = b; i < u.length; i += n) o[at++] = u[i];
  return o;
}
const types = new Map([[Float32Array, 'f4'], [Uint32Array, 'u4'], [Uint16Array, 'f2'], [Uint8Array, 'u1']]);

export function save(path, meta, arrays) {
  const blobs = [], list = [];
  let at = 0;
  for (const [name, a, shape] of arrays) {
    if (shape.reduce((s, x) => s * x, 1) !== a.length) throw Error(`${name}: ${a.length} values for shape ${shape}`);
    const b = deflateSync(planes(a), { level: 5 });
    list.push({ name, type: types.get(a.constructor), shape, at, bytes: b.length });
    blobs.push(b); at += b.length;
  }
  const body = Buffer.concat(blobs), head = Buffer.from(JSON.stringify({ ...meta, arrays: list, sum: sha(body, 64) }));
  const n = Buffer.alloc(8); n.write('RTD1'); n.writeUInt32LE(head.length, 4);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + '.part', f = openSync(tmp, 'w');
  for (const b of [n, head, body]) writeSync(f, b);
  fsyncSync(f); closeSync(f); renameSync(tmp, path);
  return n.length + head.length + body.length;
}
/** Header of a clip file, or null when there is none. */
export function head(path, checked = false) {
  if (!existsSync(path)) return null;
  const b = readFileSync(path), n = b.readUInt32LE(4), h = JSON.parse(b.subarray(8, 8 + n));
  if (checked && sha(b.subarray(8 + n), 64) !== h.sum) throw Error('damaged: ' + path);
  return h;
}
export function saveJson(path, x) {
  mkdirSync(dirname(path), { recursive: true });
  const f = openSync(path + '.part', 'w'); writeSync(f, JSON.stringify(x)); fsyncSync(f); closeSync(f); renameSync(path + '.part', path);
}
export const loadJson = (path, or) => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : or;
