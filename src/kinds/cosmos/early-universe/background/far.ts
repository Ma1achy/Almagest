// source: tools/studies/objects/cmb/make-tables.py
import raw from './far.json';
const floats = (t: string): Float32Array<ArrayBuffer> => new Float32Array(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer);
const lnZ = floats(raw.lnZ);
export const opacity = { from: raw.from, step: raw.step, table: floats(raw.lnKappa) };
export function zAt(d: number): number { const q = Math.min(lnZ.length - 1.001, Math.max(0, d / raw.farStep)), i = Math.floor(q); return Math.expm1(lnZ[i]! + (lnZ[i + 1]! - lnZ[i]!) * (q - i)); }
