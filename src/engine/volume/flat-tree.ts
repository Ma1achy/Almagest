import { cameraEye, type CameraState } from '../../core/camera';
import type { Frame } from '../../core/frames';
import { GAS_MAP_R, GAS_MAP_PHI, prepareGasMaps } from '../../makers/galaxy/physics/dust/gas-maps';
import type { GeneratedSplatBuffers } from '../../makers/galaxy/procedural';
import { VT_IDENTITY, type VtPlace } from '../../makers/galaxy/scene/placement';
import type { CellView } from '../../universe/octree';
import { vtRootLevel } from '../../universe/lattice';
import { carriedReach, discReach, together } from './box';
import { carriedContent } from './carried-gpu';
import { AT, HALO_R, discThick, gasContent, haloHeight, sceneContent } from './content';
import { vtMidplaneRange, vtMidplaneRows } from './midplane';
import { originIn, placedFrame } from './origin';
import { VtSlots } from './pool';
import { VtResidency, type VtContent } from './residency';
import { VT_BUDGET, VT_CONTENT_CAP, MAX_SYSTEMS, type VtGalaxy } from './scene';
import { debugTree, wholeTree, type TreeSource } from './scene-look';
import { VtTree } from './tree';
import { TreeFrame } from './tree-frame';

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
  constructor(scene: Frame, data: GeneratedSplatBuffers) {
    const galaxies: VtGalaxy[] = data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY, carried: data.carried?.field }];
    const haloZ = haloHeight(data.structureCtx.params.agnStrength ?? 0);
    for (const { ctx, place, carried } of galaxies.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS)) {
      const gas = ctx.gas!, rMax = gas.tables.maxR / gas.tables.kpcPerUnit;
      const { rows, params, rMin, lnSpan } = prepareGasMaps(gas, ctx, GAS_MAP_R, GAS_MAP_PHI, true);
      const middle = vtMidplaneRows(gas, ctx, rows, GAS_MAP_PHI);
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

  /** Chosen in the one walk with the stars (universe/octree.ts). */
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
