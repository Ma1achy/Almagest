import type { CraftedGas } from './index';

export interface CraftedRegion { gas: CraftedGas; walls: number; light: number; levels: Float32Array[]; rows: Float32Array<ArrayBuffer> }
