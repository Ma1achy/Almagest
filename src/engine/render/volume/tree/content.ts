import { noteFault } from '../../../../core/workers/spawn';
import { cameraEye, type CameraState } from '../../camera/flight/state';
import { succeeded, type Result } from '../../../../core/result';
import { PC_PER_KPC, type Frame } from '../../../../core/physics/frames/coordinates';
import { VT_IDENTITY, type VtPlace } from '../../../../makers/cosmos/galaxy/scene/placement';
import type { CellView } from '../../../../universe/web/octree';
import { vtRootLevel } from '../../../../universe/web/lattice';
import { carriedReach, discReach, together } from './box';
import { carriedContent } from './bricks';
import { GAS_OFFSETS, HALO_R, discThick, gasContent, haloHeight, sceneContent } from '../content';
import { vtMidplaneRange } from '../light/midplane';
import { gassy, type GasDisc, type GasStructure } from '../light/galaxy-midplanes';
import { originIn, placedFrame } from '../scene/origin';
import { VtSlots } from './slots';
import { VtResidency, type VtContent } from './residency';
import { VT_BUDGET } from '../scene/index';
import { debugTree, wholeTree, type TreeSource } from '../scene/look';
import { VtTree, type RootFault } from './index';
import { TreeFrame } from './frame';

function addRoot(tree: VtTree, scene: Frame, place: VtPlace, across: number, up: number, maxLevel?: number): Result<Frame, RootFault> {
  const frame = placedFrame(scene, place, `${scene.id}/part ${tree.roots.length}`);
  const rootLevel = vtRootLevel(across, up);
  const root = tree.addSystem({ rotation: place.rotation, scale: place.scale, translation: originIn(scene, frame, [0, 0, 0]),
    aabbLo: [-across, -across, -up], aabbHi: [across, across, up], rootLevel,
    maxLevel: maxLevel ?? rootLevel, kpcPerUnit: scene.unitPc / PC_PER_KPC, tableRow: 0, eyeRow: 0 });
  return root.ok ? succeeded(frame) : root;
}

interface RootPart { readonly place: VtPlace; readonly radius: number; readonly halfZ: number }

export function galaxyRoots(scene: Frame, parts: readonly RootPart[]): Result<Pick<FlatTree, 'tree' | 'frames'>, RootFault> {
  const tree = new VtTree(), frames: Frame[] = [];
  for (const { place, radius, halfZ } of parts) {
    const root = addRoot(tree, scene, place, radius, halfZ);
    if (!root.ok) return root;
    frames.push(root.value);
  }
  return succeeded({ tree, frames });
}

export class FlatTree implements TreeSource {
  readonly tree = new VtTree();
  readonly frames: Frame[] = [];
  readonly places: VtPlace[] = [];
  readonly content: VtContent[] = [];
  private readonly cut = new TreeFrame();
  private picture = 0;
  // source: scene-build, maximum level of the brick tree
  readonly res = new VtResidency(this.tree, new VtSlots(VT_BUDGET), 10);
  constructor(scene: Frame, data: GasStructure, discs: readonly GasDisc[]) {
    const haloZ = haloHeight(data.structureCtx.params.agnStrength ?? 0);
    for (const [i, { ctx, place, carried }] of gassy(data).entries()) {
      const { middle, params, rMin, lnSpan } = discs[i]!, gas = ctx.gas!, rMax = gas.tables.maxR / gas.tables.kpcPerUnit;
      const range = (a: number, b: number) => vtMidplaneRange(middle, rMin, lnSpan, a, b);
      const { across, up } = together([{ across: Math.max(HALO_R, rMax), up: haloZ },
        carried ? carriedReach(carried) : discReach(rMax, range(0, rMax), discThick(params[GAS_OFFSETS.lifted]!))]);
      const root = addRoot(this.tree, scene, place, across, up, this.res.maxLevel);
      if (!root.ok) { noteFault(root.error.message, scene.id); continue; }
      this.frames.push(root.value);
      this.places.push(place);
      const halo = { c: VT_IDENTITY.centre, r: HALO_R, z: haloZ };
      const disc = { content: gasContent(params, rMax, range), R: VT_IDENTITY.rotation, c: VT_IDENTITY.centre, s: 1 };
      this.content.push(carried ? carriedContent(carried, halo) : ctx.gasFree ? sceneContent([], null, -1) : sceneContent([disc], halo, this.res.maxLevel));
    }
  }

  gather(view: CellView) { this.cut.gather(this, view, [0, 0, 0]); }
  select(camera: CameraState, pix: number) {
    this.cut.fills(this, cameraEye(camera), [0, 0, 0], pix, ++this.picture);
    return this.res.stats.nodes;
  }
  debugTree(channel: 'dust' | 'gas' | 'ionised') { return debugTree(this, channel); }
  wholeTree() { return wholeTree(this); }
  poolStats() { return { nodes: this.tree.count, dustUsed: this.res.pool.dustUsed }; }
}
