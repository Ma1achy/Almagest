import type { CraftedGas } from './crafted';
import type { YoungBodies } from './young';

export interface CraftedRegion { gas: CraftedGas; young: YoungBodies; walls: number; light: number; rows: Float32Array<ArrayBuffer> }
