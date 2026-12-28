import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/population';
import type { ShellScene } from './shell';
import type { Frame } from '../../../../core/physics/frames/coordinates';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { CarriedField } from '../../../../makers/cosmos/galaxy/scene/carried';
import type { CarriedBricks } from '../carried.gpu';
import type { VtIsm } from '../../../../makers/cosmos/galaxy/physics/dust/gas/sampling/eddy';
import type { GasMaps } from '../light/gas-maps.gpu';
import type { HiiScene } from './hii';
import type { VtPlace } from '../../../../makers/cosmos/galaxy/scene/placement';
import type { PnGalaxy } from './pn-galaxy';
import type { TreeCell } from '../../../../universe/web/octree';
import { TREE_ROOM } from '../tree/budget';
import type { VtPrimSource } from '../prim-source';
import type { Vector3, VtContent, VtResidency } from '../tree/residency';
import type { StarlightScene } from '../light/starlight-scene.gpu';
import type { VtSystemDesc, VtTree } from '../tree/index';

// source: abl-cap0-r5 (coarse content = deep accuracy, 15x fewer slots)
export const VT_CONTENT_CAP = 0;
export const VT_PREDICT_S = [0.25, 0.5, 1.0] as const;
export const VT_BUDGET = TREE_ROOM;
export interface VtDebugNode extends TreeCell {   place?: Frame;   holds?: 'cells' | 'nothing' }
export interface VtGalaxy { ctx: GalaxyStructureContext; place: VtPlace; carried?: CarriedField }
export interface GalaxyBands {
  k: readonly number[]; albedo: readonly number[]; g: readonly number[];
  hydrogenLine: readonly number[];
  tables: readonly Float32Array[];
  nebula: readonly Float32Array[];
  study?: readonly Float32Array[];
}
export const MAX_SYSTEMS = 4;
export const PN_SMOOTH_ROWS = 3;
export interface VtSceneInput {
  key: string;
  galaxies: VtGalaxy[];
  gasMapPx?: number;
  catalogue?: { splats: Float32Array; count: number; gasLayers?: import('../gas-inputs').GasLayerInputs[] };
  kpcPerUnit: number;
  vol: Float32Array;
  ism: VtIsm;
  shells?: readonly { shell: Shell; at: Vector3 }[];
}

export function vtSceneVolume(vol: Float32Array, dust: number): Float32Array {
  const out = vol.slice();
  out[3] = Math.max(dust, 0);
  return out;
}

export interface VtRooted { desc: VtSystemDesc; hang?: (tree: VtTree, system: number) => void }
export type VtBuilt = Omit<VtScene, 'tree' | 'res'>;

export interface VtScene {
  key: string; hii: HiiScene;
  ctxs: GalaxyStructureContext[];
  keys: readonly string[];
  from: VtBuilt | null; stays: readonly (number | undefined)[];
  systems: readonly VtRooted[];
  tree: VtTree; res: VtResidency; gas: GasMaps;
  content: VtContent[]; prims: VtPrimSource[][];
  fixed: VtPrimSource[][];
  records?: Float32Array;
  fillData: Float32Array; kpcPerUnit: number; light: StarlightScene;
  gasMass: number[];
  bandsKey: string; tableKey: string; primsAt: number; maxLevel: number;
  frame: Frame; frames: Frame[]; places: VtPlace[]; tables: Float32Array;
  bg?: GPUBindGroup; fillBg?: GPUBindGroup;
  carried: CarriedBricks | null;
  commit: () => void;
  shared: { shells: ShellScene<Shell>; pn: (PnGalaxy | null)[] };
}
