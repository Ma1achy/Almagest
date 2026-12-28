import { COLUMNS, ROWS } from '../../simulate/worlds/light/heat';
export { COLUMNS, ROWS };

export const LAYER_TEXELS = COLUMNS * ROWS;
export const layers = (data: Float32Array, n: number): Float32Array<ArrayBuffer> => { const out = new Float32Array(4 * LAYER_TEXELS * n); out.set(data); return out; };
export interface TableRoom {
  readonly first: number;
  readonly fresh: boolean;
  put(layer: number, data: Float32Array<ArrayBuffer>): void;
  few(layer: number, data: Float32Array<ArrayBuffer>): void }
