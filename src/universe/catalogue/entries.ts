import { ENTRY_BYTES, type FarEntries } from '../interface';
import { BAND_COUNT } from '../census/starlight';

const ROWS = { name: 2, light: BAND_COUNT, rank: 1, eta: 1, address: 7, offset: 3, velocity: 3 } as const;
export function blank(n: number): FarEntries {
  return { count: n, missing: 0, gpu: new ArrayBuffer(n * ENTRY_BYTES), name: new Uint32Array(2 * n), light: new Float32Array(BAND_COUNT * n), rank: new Float32Array(n), eta: new Float64Array(n), address: new Int32Array(7 * n), offset: new Float64Array(3 * n), velocity: new Float32Array(3 * n) };
}
export function slice(e: FarEntries, a: number, b: number): FarEntries {
  const out = { ...e, count: b - a, gpu: e.gpu.slice(a * ENTRY_BYTES, b * ENTRY_BYTES) } as unknown as Record<string, unknown>;
  for (const [k, w] of Object.entries(ROWS)) out[k] = (e as unknown as Record<string, Float32Array>)[k]!.slice(a * w, b * w);
  return out as unknown as FarEntries;
}
export function pickRows(e: FarEntries, rows: number[]): FarEntries {
  const out = blank(rows.length), g = new Uint8Array(e.gpu), h = new Uint8Array(out.gpu);
  out.missing = e.missing;
  rows.forEach((r, n) => { h.set(g.subarray(r * ENTRY_BYTES, (r + 1) * ENTRY_BYTES), n * ENTRY_BYTES); for (const [k, w] of Object.entries(ROWS)) { const a = (e as unknown as Record<string, Float32Array>)[k]!, b = (out as unknown as Record<string, Float32Array>)[k]!; for (let i = 0; i < w; i++) b[n * w + i] = a[r * w + i]!; } });
  return out;
}
