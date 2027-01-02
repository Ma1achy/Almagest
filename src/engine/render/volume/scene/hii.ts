import type { VtPrimSource } from '../prim-source';
import type { HiiCluster, BirthCloud } from '../../../../makers/cosmos/galaxy/scene/regions/hii-clusters';
import type { GasDensity } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front';
import type { CraftedRegion } from '../../../../makers/cosmos/galaxy/physics/nebular/crafted/region';

export interface HiiLight { near: number; reach: number; light: number }
export interface HiiScene { light: HiiLight[]; regions: Region[]; prims: VtPrimSource[][]; rows: Float32Array; firstRow: number; leaked: number[] }
export interface Lit { c: HiiCluster; stars: number; core: number; system: number; rMax: number; radius: number; pc: number }
export interface Region extends Lit { out: number; halo: number; near: number; scatters: number;
  row: number; share: number; cloud: BirthCloud; kept: number; plane: number; spread: number; slot: Slot | null; front?: number; far?: number; known?: number; map: number; craft?: CraftedRegion | null; gas: () => GasDensity; seed: number; crafted: boolean; live: boolean }
export interface Slot { i: number; x: number; y: number; n: number; region: Region | null }
