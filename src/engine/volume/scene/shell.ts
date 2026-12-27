import type { VtPrimSource } from '../prim-source';
type V3 = [number, number, number];

interface Placed<Shell> { s: Shell; at: V3; system: number; pc: number; slot: Slot<Shell> | null }
interface Slot<Shell> { i: number; n: number; shell: Placed<Shell> | null }
export interface ShellScene<Shell> { shells: Placed<Shell>[]; prims: VtPrimSource[]; rows: Float32Array; firstRow: number }
