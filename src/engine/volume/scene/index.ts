import type { Shell } from '../../../kinds/remnant/population';
import type { ShellScene } from './shell';
/** What a scene of the brick tree is made from, and what it is once built (scene-build.ts). */
import type { Frame } from '../../../core/camera/frames';
import type { GalaxyStructureContext } from '../../../makers/galaxy/subsystems/galaxy-field';
import type { CarriedField } from '../carried';
import type { CarriedBricks } from '../carried-gpu';
import type { VtIsm } from '../fill-tables';
import type { GasMaps } from '../light/gas-maps.gpu';
import type { HiiScene } from './hii';
import type { VtPlace } from '../../../makers/galaxy/scene/placement';
import type { PnGalaxy } from './pn-galaxy';
import type { TreeCell } from '../../../universe/web/octree';
import { TREE_ROOM } from '../tree/budget';
import type { VtPrimSource } from '../prim-source';
import type { V3, VtContent, VtResidency } from '../tree/residency';
import type { StarlightScene } from '../light/starlight-scene.gpu';
import type { VtSystemDesc, VtTree } from '../tree/index';

/**
 * Content levels. The sampler reads the gas maps directly (ruling 2), so the
 * bricks hold only the smooth halo, the nebular channels and the node bounds:
 * coarse content measured as accurate as deep content on every spec
 * sightline (abl-cap0-r5) with 15x fewer slots.
 */
export const VT_CONTENT_CAP = 0;
/** Prefetch horizon (s) of the predicted eyes along the camera velocity (6.2). */
export const VT_PREDICT_S = [0.25, 0.5, 1.0] as const;
export const VT_BUDGET = TREE_ROOM;
export interface VtDebugNode extends TreeCell { /** Whose axes the box stands in; none: the scene's. */ place?: Frame; /** A parent, or a cell with nothing in it. */ holds?: 'cells' | 'nothing' }
export interface VtGalaxy { ctx: GalaxyStructureContext; place: VtPlace; carried?: CarriedField }
/** What the picture's three channels see of one galaxy, at its own redshift (renderer.ts galaxyBands). */
export interface GalaxyBands {
  /** Extinction over tau_V, single-scattering albedo and asymmetry. */
  k: readonly number[]; albedo: readonly number[]; g: readonly number[];
  /** 21 cm light of one hydrogen atom (spectra.ts hydrogenLineFlux). */
  hydrogenLine: readonly number[];
  /** The compiled band tables: the display's, then each supplementary filter's. */
  tables: readonly Float32Array[];
  /** For each of those, the colours of the nebular line groups and of young stars (spectra.ts nebularGroupLight). */
  nebula: readonly Float32Array[];
  /** The same for the channels of the scene's studied nebula, if it has one (spectra.ts studyLight). */
  study?: readonly Float32Array[];
}
/** Galaxies one scene holds. */
export const MAX_SYSTEMS = 4;
/** Rows of a galaxy's smooth nebula light in the spectra pass: of its bulge, its outer disc and its inner disc (stellar-spectra.wgsl spectra_merge). */
export const PN_SMOOTH_ROWS = 3;
export interface VtSceneInput {
  /** Changes whenever any input below changes (scene version). */
  key: string;
  galaxies: VtGalaxy[];
  gasMapPx?: number;
  catalogue?: { splats: Float32Array; count: number; gasLayers?: import('../gas-inputs').GasLayerInputs[] };
  /** kpc per world unit of the scene. */
  kpcPerUnit: number;
  /** The compiled VolumetricUniform (all floats). */
  vol: Float32Array;
  ism: VtIsm;
  /** Remnants or bubbles shown beside the first galaxy (engine/study/debris/shells.ts). */
  shells?: readonly { shell: Shell; at: V3 }[];
}

/**
 * The volumetric uniform a tree is built from: with the dust's own strength
 * (float 3) whatever the display's dust switch says. The switch acts per frame
 * (writeFrame), so it never rebuilds the tree.
 */
export function vtSceneVolume(vol: Float32Array, dust: number): Float32Array {
  const out = vol.slice();
  out[3] = Math.max(dust, 0);
  return out;
}

/** A galaxy for the tree: its box, and what is hung on its nodes once it is there. */
export interface VtRooted { desc: VtSystemDesc; hang?: (tree: VtTree, system: number) => void }
/** What the build makes: all of a scene but what it borrows. */
export type VtBuilt = Omit<VtScene, 'tree' | 'res'>;

/** A scene in the tree: its galaxies, with all that the march and the fills read of them. */
export interface VtScene {
  key: string; hii: HiiScene;
  ctxs: GalaxyStructureContext[];
  /** What each galaxy's bricks, gas and maps are made from, in a word ('': never the same as another). */
  keys: readonly string[];
  /** The scene that was shown while this one was made, and for each galaxy its number there if it is in both: it keeps what it has on the card. */
  from: VtBuilt | null; stays: readonly (number | undefined)[];
  /** Its galaxies as they come into the store's tree. */
  systems: readonly VtRooted[];
  /** Borrowed from the store, from the moment it is shown. */
  tree: VtTree; res: VtResidency; gas: GasMaps;
  content: VtContent[]; prims: VtPrimSource[][];
  /** The prims that do not depend on the view; planetary nebulae join them (pn-gpu.ts). */
  fixed: VtPrimSource[][];
  /** The catalogue the cluster prims index. */
  records?: Float32Array;
  /** Its rows of the store's fill data. */
  fillData: Float32Array; kpcPerUnit: number; light: StarlightScene;
  /** Gas mass of each galaxy, relative (its share of the dust where galaxies overlap). */
  gasMass: number[];
  bandsKey: string; tableKey: string; primsAt: number; maxLevel: number;
  /** The scene's frame, each galaxy's in it, and where they are placed. */
  frame: Frame; frames: Frame[]; places: VtPlace[]; tables: Float32Array;
  /** Group VT_GROUP for the march (origin-relative transforms) and for the fills (the tree's own). */
  bg?: GPUBindGroup; fillBg?: GPUBindGroup;
  carried: CarriedBricks | null;
  /** Writes this scene's rows into the buffers every scene shares. Only for the scene that is shown. */
  commit: () => void;
  /** What goes into the buffers that every scene shares, once this one is shown. */
  shared: { shells: ShellScene<Shell>; pn: (PnGalaxy | null)[] };
}
