import type { CraftedGas } from './index';
import type { YoungBodies } from '../regions/young';

export interface CraftedRegion { gas: CraftedGas; young: YoungBodies; walls: number; light: number; rows: Float32Array<ArrayBuffer> }
