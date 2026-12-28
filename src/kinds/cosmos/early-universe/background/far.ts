import { defaultCosmology } from '../../../../core/physics/cosmology';
// source: tools/studies/objects/cmb/make-tables.py
import raw from './far.json';
const floats = (t: string): Float32Array<ArrayBuffer> => new Float32Array(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer);
export const opacity = { from: raw.from, step: raw.step, table: floats(raw.lnKappa) };
export const zAt = (distanceMpc: number) => defaultCosmology().redshiftAtComovingMpc(distanceMpc);
