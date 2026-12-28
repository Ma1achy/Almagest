import * as det from '../../core/math/det';
import { attempt, attemptAsync, broken, failed, succeeded, type Result } from '../../core/result';
import { ENTRY_BYTES, type FarEntries, type Place, type Vec3 } from '../interface';

/** What was asked for and answered to the end: from home, `half` in radians. */
export interface FirstLook { axis: Vec3; half: number; magnitude: number }
export interface FirstSky {   from: Place; looks: FirstLook[]; entries: FarEntries }
const ROW = ENTRY_BYTES + 2 + 12 + 12 + 4 + 16 + 4;
const LIGHT = 4000, STEP = 1 / 65536;

export function packSky(sky: FirstSky): Uint8Array<ArrayBuffer> {
  const { from, looks, entries: e } = sky, head = new TextEncoder().encode(JSON.stringify({ count: e.count, from, looks, rowBytes: ROW })), out = new Uint8Array(4 + head.length + e.count * ROW), v = new DataView(out.buffer);
  v.setUint32(0, head.length, true); out.set(head, 4);
  const put = (at: number, x: number, bits: 16 | 'u16') => { const low = bits === 16 ? -32768 : 0; if (!Number.isInteger(x) || x < low || x >= low + 65536) broken(`${x} does not fit the first sky`, RangeError); if (low) v.setInt16(at, x, true); else v.setUint16(at, x, true); };
  for (let i = 0, o = 4 + head.length; i < e.count; i++, o += ROW) {
    out.set(new Uint8Array(e.gpu, i * ENTRY_BYTES, ENTRY_BYTES), o);
    let p = o + ENTRY_BYTES; const a = e.address.subarray(7 * i, 7 * i + 7);
    put(p, a[0]!, 16); p += 2;
    for (let k = 1; k < 7; k++, p += 4) v.setInt32(p, a[k]!, true);
    v.setUint32(p, e.name[2 * i]!, true); p += 4;
    for (let b = 0; b < 8; b++, p += 2) { const x = e.light[8 * i + b]!; put(p, x > 0 ? Math.max(1, Math.round((det.log10(x) + 1) * LIGHT)) : 0, 'u16'); }
    v.setFloat32(p, e.rank[i]!, true);
  }
  return out;
}
type SkyFault = { kind: 'header' | 'rows'; message: string } | { kind: 'download'; message: string; cause: unknown }
  | { kind: 'response'; message: string; status: number };
export function unpackSky(bytes: Uint8Array): Result<FirstSky, SkyFault> {
  const invalid = { kind: 'header', message: 'The first sky has a damaged header' } as const;
  if (bytes.length < 4) return failed(invalid);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), long = v.getUint32(0, true);
  if (long > bytes.length - 4) return failed(invalid);
  const header = attempt(() => JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as
    { count: number; from: Place; rowBytes?: number; looks: FirstLook[] }, () => invalid);
  if (!header.ok) return header;
  if (!header.value) return failed(invalid);
  const { count: n, from, looks, rowBytes = ROW - 2 } = header.value;
  const vector = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (!Number.isSafeInteger(n) || n < 0 || !vector(from?.cell) || !vector(from?.offset) || !Array.isArray(looks)
    || looks.some(look => !vector(look?.axis) || !Number.isFinite(look.half) || !Number.isFinite(look.magnitude))) return failed(invalid);
  if ((rowBytes !== ROW && rowBytes !== ROW - 2) || bytes.byteLength !== 4 + long + n * rowBytes) {
    return failed({ kind: 'rows', message: 'The first sky is cut short' });
  }
  const gpu = new ArrayBuffer(n * ENTRY_BYTES), rows = new Uint8Array(gpu), e: FarEntries = { count: n, missing: 0, gpu, name: new Uint32Array(2 * n), light: new Float32Array(8 * n), rank: new Float32Array(n), eta: new Float64Array(n), address: new Int32Array(7 * n), offset: new Float64Array(3 * n), velocity: new Float32Array(3 * n) };
  for (let i = 0, o = 4 + long; i < n; i++, o += rowBytes) {
    rows.set(bytes.subarray(o, o + ENTRY_BYTES), i * ENTRY_BYTES);
    for (let a = 0; a < 3; a++) e.offset[3 * i + a] = (v.getUint16(o + 12 + 2 * a, true) + 0.5) * STEP - 0.5;
    let p = o + ENTRY_BYTES;
    e.address[7 * i] = v.getInt16(p, true); p += 2;
    for (let k = 1; k < 7; k++, p += 4) e.address[7 * i + k] = v.getInt32(p, true);
    e.name[2 * i] = v.getUint32(p, true); p += 4; e.name[2 * i + 1] = v.getUint32(o + 20, true);
    for (let b = 0; b < 8; b++, p += 2) { const x = v.getUint16(p, true); e.light[8 * i + b] = x ? det.pow10(x / LIGHT - 1) : 0; }
    e.rank[i] = rowBytes === ROW ? v.getFloat32(p, true) : v.getInt16(p, true) / 1000;
  }
  return succeeded({ from, looks, entries: e });
}
export async function firstSky(): Promise<Result<FirstSky, SkyFault>> {
  const download = (cause: unknown) => ({ kind: 'download', message: 'The first sky could not be downloaded', cause } as const);
  const request = await attemptAsync(() => fetch(new URL('./opening.bin', import.meta.url)), download);
  if (!request.ok) return request;
  const response = request.value;
  if (!response.ok) return failed({ kind: 'response', status: response.status, message: 'The first sky did not come: ' + response.status });
  const bytes = await attemptAsync(() => response.arrayBuffer(), download);
  return bytes.ok ? unpackSky(new Uint8Array(bytes.value)) : bytes;
}
