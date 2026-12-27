import { noteFault } from '../../core/spawn';
import { attempt, attemptAsync, failed, succeeded, type Result } from '../../core/result';
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
export function crcPng(b: Uint8Array): number { let c = 0xffffffff; for (const v of b) c = TABLE[(c ^ v) & 255]! ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; }
export const SIGN = [137, 80, 78, 71, 13, 10, 26, 10];
export function chunk(type: string, data: Uint8Array): Uint8Array {
  const o = new Uint8Array(data.length + 12), v = new DataView(o.buffer);
  v.setUint32(0, data.length); for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i);
  o.set(data, 8); v.setUint32(8 + data.length, crcPng(o.subarray(4, 8 + data.length)));
  return o;
}
export function join(parts: Uint8Array[]): Uint8Array {
  const o = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let at = 0;
  for (const p of parts) { o.set(p, at); at += p.length; }
  return o;
}
export type PngFault = { kind: 'compression' | 'cancel'; message: string; cause: unknown }
  | { kind: 'oversize'; message: string; bytes: number; limit: number };

async function through(data: Uint8Array, compress: boolean, most: number): Promise<Result<Uint8Array, PngFault>> {
  const fault = (cause: unknown): PngFault => ({ kind: 'compression', cause,
    message: compress ? 'Could not compress the picture' : 'Could not read the compressed picture' });
  const stream = attempt(() => {
    const by = compress ? new CompressionStream('deflate') : new DecompressionStream('deflate');
    return new Blob([data as BlobPart]).stream().pipeThrough(by).getReader();
  }, fault);
  if (!stream.ok) return stream;
  const reader = stream.value, out: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const part = await attemptAsync(() => reader.read(), fault);
    if (!part.ok) return part;
    if (part.value.done) return succeeded(join(out));
    bytes += part.value.value.length;
    if (bytes > most) {
      const stopped = await attemptAsync(() => reader.cancel(), cause => ({
        kind: 'cancel', message: 'Could not stop reading an oversized picture', cause,
      } as const));
      if (!stopped.ok) return stopped;
      return failed({ kind: 'oversize', message: 'The picture is larger than it says', bytes, limit: most });
    }
    out.push(part.value.value);
  }
}
export interface Picture { width: number; height: number;   data: Uint8ClampedArray }

export async function encodePng(p: Picture, extra: Uint8Array[] = [], srgb = true): Promise<Result<Uint8Array, PngFault>> {
  const { width: w, height: h, data } = p, line = w * 4, raw = new Uint8Array((line + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (line + 1), s = y * line; raw[o] = y ? 2 : 0;
    if (!y) raw.set(data.subarray(0, line), 1); else for (let i = 0; i < line; i++) raw[o + 1 + i] = data[s + i]! - data[s + i - line]!;
  }
  const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head.set([8, 6, 0, 0, 0], 8);
  const z = await through(raw, true, Infinity);
  if (!z.ok) return z;
  return succeeded(join([Uint8Array.from(SIGN), chunk('IHDR', head), ...srgb ? [chunk('sRGB', new Uint8Array(1))] : [], ...extra, chunk('IDAT', z.value), chunk('IEND', new Uint8Array(0))]));
}
/** The plain kinds only (8 bits, not interlaced, no palette); null for others: let the browser decode those. */
export async function decodePng(file: Uint8Array): Promise<Picture | null> {
  if (SIGN.some((b, i) => file[i] !== b)) return null;
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength), parts: Uint8Array[] = [];
  let w = 0, h = 0, n = 0;
  for (let at = 8; at + 12 <= file.length;) {
    const len = v.getUint32(at), type = String.fromCharCode(...file.subarray(at + 4, at + 8)), d = file.subarray(at + 8, at + 8 + len);
    if (at + 12 + len > file.length) return null;
    if (type === 'IHDR') {
      if (len < 13) return null;
      w = v.getUint32(at + 8); h = v.getUint32(at + 12); n = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[d[9]!] ?? 0;
      if (d[8] !== 8 || !n || d[12] || !w || !h || w * h > 1.2e8) return null;
    } else if (type === 'tRNS') return null; else if (type === 'IDAT') parts.push(d); else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (!w || !parts.length) return null;
  const line = w * n, size = (line + 1) * h;
  const expanded = await through(join(parts), false, size);
  if (!expanded.ok) {
    const fault = expanded.error;
    noteFault(fault.message, fault.kind === 'oversize' ? String(fault.bytes) : String(fault.cause));
    return null;
  }
  const raw = expanded.value;
  if (raw.length < size) return null;
  const out = new Uint8ClampedArray(w * h * 4);
  let up: Uint8Array = new Uint8Array(line);
  for (let y = 0; y < h; y++) {
    const o = y * (line + 1), kind = raw[o]!, r = raw.subarray(o + 1, o + 1 + line);
    if (kind === 1) for (let i = n; i < line; i++) r[i]! += r[i - n]!;
    else if (kind === 2) for (let i = 0; i < line; i++) r[i]! += up[i]!;
    else if (kind === 3) for (let i = 0; i < line; i++) r[i]! += ((i >= n ? r[i - n]! : 0) + up[i]!) >> 1;
    else if (kind === 4) for (let i = 0; i < line; i++) {
      const a = i >= n ? r[i - n]! : 0, b = up[i]!, c = i >= n ? up[i - n]! : 0, q = a + b - c, x = Math.abs(q - a), z = Math.abs(q - b), t = Math.abs(q - c);
      r[i]! += x <= z && x <= t ? a : z <= t ? b : c;
    } else if (kind) return null;
    for (let x = 0, i = 0, j = y * w * 4; x < w; x++, i += n, j += 4) {
      if (n > 2) { out[j] = r[i]!; out[j + 1] = r[i + 1]!; out[j + 2] = r[i + 2]!; out[j + 3] = n === 4 ? r[i + 3]! : 255; }
      else { out[j] = out[j + 1] = out[j + 2] = r[i]!; out[j + 3] = n === 2 ? r[i + 1]! : 255; }
    }
    up = r;
  }
  return { width: w, height: h, data: out };
}
