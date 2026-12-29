// The reading half of pack.mjs, for the check stage.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
const make = { f4: Float32Array, u4: Uint32Array, f2: Uint16Array, u1: Uint8Array };
export function read(path) {
  const b = readFileSync(path), n = b.readUInt32LE(4), h = JSON.parse(b.subarray(8, 8 + n)), arrays = {};
  for (const a of h.arrays) {
    const p = inflateSync(b.subarray(8 + n + a.at, 8 + n + a.at + a.bytes)), T = make[a.type], w = T.BYTES_PER_ELEMENT, m = p.length / w, u = new Uint8Array(p.length);
    for (let c = 0; c < w; c++) for (let i = 0; i < m; i++) u[w * i + c] = p[c * m + i];
    arrays[a.name] = new T(u.buffer);
  }
  return { ...h, arrays };
}
