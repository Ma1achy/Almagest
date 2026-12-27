import { cameraEye, type CameraState } from '../../../core/camera/state';
import type { Frame } from '../../../core/camera/frames';
import { GAS_MAP_R, GAS_MAP_PHI, prepareGasMaps } from '../../../makers/galaxy/physics/dust/gas/maps';
import type { GeneratedSplatBuffers } from '../../../makers/galaxy/presets/procedural/index';
import { VT_IDENTITY, type VtPlace } from '../../../makers/galaxy/scene/placement';
import type { CellView } from '../../../universe/web/octree';
import { vtRootLevel } from '../../../universe/web/lattice';
import { carriedReach, discReach, together } from './box';
import { carriedContent } from '../carried-gpu';
import { AT, HALO_R, discThick, gasContent, haloHeight, sceneContent } from '../content';
import { vtMidplaneRange } from '../light/midplane';
import { gassy } from '../light/galaxy-midplanes';
import { originIn, placedFrame } from '../scene/origin';
import { VtSlots } from './pool';
import { VtResidency, type VtContent } from './residency';
import { VT_BUDGET, VT_CONTENT_CAP } from '../scene/index';
import { debugTree, wholeTree, type TreeSource } from '../scene/look';
import { VtTree } from './index';
import { TreeFrame } from './frame';

/** The brick tree with its content and slots, chosen as for the photograph, and no graphics device. */
export class FlatTree implements TreeSource {
  readonly tree = new VtTree();
  readonly frames: Frame[] = [];
  readonly places: VtPlace[] = [];
  readonly content: VtContent[] = [];
  private readonly cut = new TreeFrame();
  private picture = 0;
  // source: scene-build, maximum level of the brick tree
  readonly res = new VtResidency(this.tree, new VtSlots(VT_BUDGET), 10);
  constructor(scene: Frame, data: GeneratedSplatBuffers, middles: readonly Float32Array[]) {
    const haloZ = haloHeight(data.structureCtx.params.agnStrength ?? 0);
    for (const [i, { ctx, place, carried }] of gassy(data).entries()) {
      const middle = middles[i]!, gas = ctx.gas!, rMax = gas.tables.maxR / gas.tables.kpcPerUnit;
      const { params, rMin, lnSpan } = prepareGasMaps(gas, ctx, GAS_MAP_R, GAS_MAP_PHI, true);
      const range = (a: number, b: number) => vtMidplaneRange(middle, rMin, lnSpan, a, b);
      const { across, up } = together([{ across: Math.max(HALO_R, rMax), up: haloZ },
        carried ? carriedReach(carried) : discReach(rMax, range(0, rMax), discThick(params[AT.lifted]!))]);
      const frame = placedFrame(scene, place, `${scene.id}/part ${this.frames.length}`);
      this.tree.addSystem({ rotation: place.rotation, scale: place.scale, translation: originIn(scene, frame, [0, 0, 0]),
        aabbLo: [-across, -across, -up], aabbHi: [across, across, up], rootLevel: vtRootLevel(across, up),
        maxLevel: this.res.maxLevel, kpcPerUnit: scene.unitPc / 1000, tableRow: 0, eyeRow: 0 });
      this.frames.push(frame);
      this.places.push(place);
      const halo = { c: VT_IDENTITY.centre, r: HALO_R, z: haloZ };
      const disc = { content: gasContent(params, rMax, range), R: VT_IDENTITY.rotation, c: VT_IDENTITY.centre, s: 1 };
      this.content.push(carried ? carriedContent(carried, halo) : ctx.gasFree ? sceneContent([], null, -1) : sceneContent([disc], halo, VT_CONTENT_CAP));
    }
  }

  /** Chosen in the one walk with the stars (universe/web/octree.ts). */
  gather(view: CellView) { this.cut.gather(this, view, [0, 0, 0]); }
  /** Gives slots to what was gathered. */
  select(camera: CameraState, pix: number) {
    this.cut.fills(this, cameraEye(camera), [0, 0, 0], pix, ++this.picture);
    return this.res.stats.nodes;
  }
  debugTree(channel: 'dust' | 'gas' | 'ionised') { return debugTree(this, channel); }
  wholeTree() { return wholeTree(this); }
  poolStats() { return { nodes: this.tree.count, dustUsed: this.res.pool.dustUsed }; }
}
