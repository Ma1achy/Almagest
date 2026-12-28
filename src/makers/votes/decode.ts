import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
/**
 * The Galaxy Zoo 2 catalogue (`public/votes/gz2.bin`): 239,695 galaxies, packed column by column:
 *
 *   gzip -> for each field of `hdr.fields`, N bytes (one per galaxy);
 *   then RA and Dec as 24-bit planes (3 x N bytes each, high byte first);
 *   then the DR7 object ids as delta-coded unsigned LEB128 varints (id = previous id + varint).
 *
 * Unpacked it holds 11.3 MB (the columns are views of it), RA and Dec as `Float64Array` (3.8 MB)
 * and the ids as a `BigUint64Array` (1.9 MB; they exceed 2^53). The bytes are scaled when asked
 * for, by `./fields.ts`.
 */

export interface CatalogueHeader {
  n: number;
  fields: string[];
  idbytes: number;
}

export interface Catalogue {
  n: number;
  fields: string[];
  cols: Record<string, Uint8Array>;
  /** Right ascension in degrees (0 to 360). */
  ra: Float64Array;
  /** Declination in degrees (-90 to 90). */
  dec: Float64Array;
  // source: SDSS DR7
  objid: BigUint64Array;
}

export type CatalogueFault =
  | { kind: 'unsupported'; message: string }
  | { kind: 'decompression' | 'download'; cause: unknown; message: string }
  | { kind: 'http'; status: number; message: string }
  | { kind: 'length'; expected: number; actual: number; message: string }
  | { kind: 'identifier'; row: number; offset: number; message: string };

export async function gunzip(bytes: Uint8Array): Promise<Result<Uint8Array, CatalogueFault>> {
  if (typeof DecompressionStream === 'undefined') return failed({ kind: 'unsupported', message: 'This browser cannot unpack the catalogue' });
  return attemptAsync(async () => {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }, cause => ({ kind: 'decompression', cause, message: 'The catalogue could not be unpacked. ' + String(cause) } as const));
}

export function decodeCatalogueBytes(buf: Uint8Array, hdr: CatalogueHeader): Result<Catalogue, CatalogueFault> {
  const N = hdr.n;
  const F = hdr.fields;
  const want = (F.length + 6) * N + hdr.idbytes;
  if (buf.length !== want) return failed({ kind: 'length', expected: want, actual: buf.length,
    message: `Catalogue has ${buf.length} bytes, the header says ${want}` });
  let off = 0;
  const cols: Record<string, Uint8Array> = {};
  for (const f of F) {
    cols[f] = buf.subarray(off, off + N);
    off += N;
  }
  const u24 = (o: number): Float64Array => {
    const a = buf.subarray(o, o + N);
    const b = buf.subarray(o + N, o + 2 * N);
    const c = buf.subarray(o + 2 * N, o + 3 * N);
    const out = new Float64Array(N);
    for (let i = 0; i < N; i++)
      out[i] = (((a[i] as number) << 16) | ((b[i] as number) << 8) | (c[i] as number)) / 16777215;
    return out;
  };
  const ra = u24(off);
  off += 3 * N;
  const dec = u24(off);
  off += 3 * N;
  for (let i = 0; i < N; i++) {
    ra[i] = (ra[i] as number) * 360;
    dec[i] = (dec[i] as number) * 180 - 90;
  }
  const objid = new BigUint64Array(N);
  let cur = 0n;
  let j = off;
  for (let k = 0; k < N; k++) {
    let lo = 0;
    let shift = 0;
    let big = 0n;
    for (;;) {
      if (j >= buf.length || shift >= 64) return failed({ kind: 'identifier', row: k, offset: j, message: `Invalid galaxy number in row ${k}` });
      const byte = buf[j++]!;
      if (shift < 28) lo += (byte & 127) * 2 ** shift;
      else big |= BigInt(byte & 127) << BigInt(shift);
      shift += 7;
      if (!(byte & 128)) break;
    }
    cur += BigInt(lo) + big;
    if (cur > 0xffffffffffffffffn) return failed({ kind: 'identifier', row: k, offset: j, message: `Galaxy number in row ${k} exceeds 64 bits` });
    objid[k] = cur;
  }
  if (j !== buf.length) return failed({ kind: 'length', expected: j, actual: buf.length, message: `Catalogue has ${buf.length - j} bytes left after the ids` });
  return succeeded({ n: N, fields: F, cols, ra, dec, objid });
}
