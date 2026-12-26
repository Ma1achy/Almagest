import { cameraEye, cameraFocalPx, type CameraState } from '../../core/camera';
import type { Frame } from '../../core/frames';
import { GAS_MAP_R, GAS_MAP_PHI, prepareGasMaps } from '../../makers/galaxy/physics/dust/gas-maps';
import type { GeneratedSplatBuffers } from '../../makers/galaxy/procedural';
import { VT_IDENTITY } from '../../makers/galaxy/scene/placement';
import { vtCellSize, vtRootLevel } from '../../universe/lattice';
import { carriedReach, discReach, together } from './box';
import { carriedContent } from './carried-gpu';
import { AT, HALO_R, discThick, gasContent, haloHeight, sceneContent } from './content';
import { vtMidplaneRange, vtMidplaneRows } from './gas';
import { originIn, placedFrame } from './origin';
import { VtSlots } from './pool';
import { VtResidency, type V3, type VtContent } from './residency';
import { VT_BUDGET, VT_CONTENT_CAP, MAX_SYSTEMS, type VtDebugNode, type VtGalaxy } from './scene';
import { VtNodeWord } from './layout';
import { VtTree } from './tree';

export interface CellBounds { place: Frame; low: V3; high: V3; dims: readonly [number, number, number]; edge: number }

export class FlatTree {
  readonly tree = new VtTree();
  readonly frames: Frame[] = [];
  private readonly content: VtContent[] = [];
  private picture = 0;
  // source: scene-build, maximum level of the brick tree
  readonly res = new VtResidency(this.tree, new VtSlots(VT_BUDGET), 10);
  constructor(private readonly scene: Frame, data: GeneratedSplatBuffers) {
    const galaxies: VtGalaxy[] = data.galaxies ?? [{ ctx: data.structureCtx, place: VT_IDENTITY, carried: data.carried?.field }];
    const haloZ = haloHeight(data.structureCtx.params.agnStrength ?? 0);
    for (const { ctx, place, carried } of galaxies.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS)) {
      const gas = ctx.gas!, rMax = gas.tables.maxR / gas.tables.kpcPerUnit;
      const { rows, params, rMin, lnSpan } = prepareGasMaps(gas, ctx, GAS_MAP_R, GAS_MAP_PHI, true);
      const middle = vtMidplaneRows(gas, ctx, rows, GAS_MAP_PHI);
      const range = (a: number, b: number) => vtMidplaneRange(middle, rMin, lnSpan, a, b);
      const { across, up } = together([{ across: Math.max(HALO_R, rMax), up: haloZ },
        carried ? carriedReach(carried) : discReach(rMax, range(0, rMax), discThick(params[AT.lifted]!))]);
      const system = this.tree.addSystem({ rotation: place.rotation, scale: place.scale, translation: [0, 0, 0],
        aabbLo: [-across, -across, -up], aabbHi: [across, across, up], rootLevel: vtRootLevel(across, up),
        maxLevel: this.res.maxLevel, kpcPerUnit: scene.unitPc / 1000, tableRow: 0, eyeRow: 0 });
      this.frames.push(placedFrame(scene, place, 'scene/' + system));
      const halo = { c: VT_IDENTITY.centre, r: HALO_R, z: haloZ };
      const disc = { content: gasContent(params, rMax, range), R: VT_IDENTITY.rotation, c: VT_IDENTITY.centre, s: 1 };
      this.content.push(carried ? carriedContent(carried, halo) : ctx.gasFree ? sceneContent([], null, -1) : sceneContent([disc], halo, VT_CONTENT_CAP));
    }
  }

  /** Every node there is, parents too, and the box of each galaxy's roots. */
  whole() {
    const { tree } = this, nodes: VtDebugNode[] = [], bounds: CellBounds[] = [];
    for (let i = 0; i < this.frames.length; i++) {
      const place = this.frames[i]!, root = tree.roots[i]!, edge = vtCellSize(root.level);
      const count = root.dims[0] * root.dims[1] * root.dims[2];
      const visit = (n: number) => {
        nodes.push({ place, ...tree.box(n), level: tree.level(n), missing: false });
        const child = tree.word(n, VtNodeWord.child);
        if (child) for (let k = 0; k < 8; k++) visit(child + k);
      };
      for (let n = 0; n < count; n++) visit(root.first + n);
      const low = root.lo.map(x => x * edge) as V3;
      bounds.push({ place, low, high: low.map((x, a) => x + root.dims[a]! * edge) as V3, dims: root.dims, edge });
    }
    return { nodes, bounds };
  }

  select(camera: CameraState, leaves?: VtDebugNode[]) {
    const eye = cameraEye(camera), pix = 2 / cameraFocalPx(camera);
    const frame = ++this.picture;
    let nodes = 0;
    for (let i = 0; i < this.frames.length; i++) {
      const place = this.frames[i]!;
      this.res.select(i, this.content[i]!, [{ eye: originIn(this.scene, place, eye), pix }], {
        frame, leaf: leaves && ((node, level, missing) => {
          const { lo, edge } = this.tree.box(node);
          leaves.push({ place, lo, edge, level, missing });
        }),
      });
      nodes += this.res.stats.nodes;
    }
    return nodes;
  }
}
