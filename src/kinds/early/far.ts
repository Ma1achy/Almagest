/** Two rows of the old solver that the page itself needs (tools/objects/cmb/make-tables.py writes far.json): redshift against distance from home, and how thick the gas is there. */
import raw from './far.json';
const floats = (t: string): Float32Array<ArrayBuffer> => new Float32Array(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer);
const lnZ = floats(raw.lnZ);
/** ln of the light lost for each cMpc, against the distance from home. */
export const opacity = { from: raw.from, step: raw.step, table: floats(raw.lnKappa) };
/** Redshift at a distance from home, cMpc, with the clock stopped. */
export function zAt(d: number): number { const q = Math.min(lnZ.length - 1.001, Math.max(0, d / raw.farStep)), i = Math.floor(q); return Math.expm1(lnZ[i]! + (lnZ[i + 1]! - lnZ[i]!) * (q - i)); }
