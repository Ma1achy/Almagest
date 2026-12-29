import { cameraFocalPx, type CameraState } from '../core/camera';
import type { Frame } from '../core/frames';
import { generateProceduralSplats } from '../makers/galaxy/procedural';
import { USE_GAS_FIELD } from '../makers/galaxy/physics/galaxy-model';
import { projectedFraction, StellarField } from '../makers/galaxy/scene/stellar-footprint';
import { resolvedStarFracOf } from '../makers/galaxy/scene/populations';
import { CameraStarfieldRefiner } from '../makers/galaxy/subsystems/camera-starfield';
import { tierBudgets } from '../makers/galaxy/subsystems/disc-pattern';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word, type ProceduralGalaxyParams } from '../makers/galaxy/types';
import { pointRows } from './light/lens/points';
import { FlatScene } from './flat-scene';
import { FlatTree } from './volume/flat-tree';

export function starList(out: FlatScene, frame: number, records: Float32Array, count: number, colour: number, rows?: Uint32Array, weights?: Float32Array) {
  out.marks.reserve(out.marks.count + count);
  for (let j = 0; j < count; j++) {
    const i = rows ? rows[j]! : j;
    if (weights && weights[i]! <= 0) continue;
    const at = i * stride + Word.pos, q = i * stride + Word.quat;
    const own = records[q + 3] === 2;
    const x = records[at]! + (own ? records[q]! : 0);
    const y = records[at + 1]! + (own ? records[q + 1]! : 0);
    const z = records[at + 2]! + (own ? records[q + 2]! : 0);
    out.mark(frame, x, y, z, colour, 2);
  }
}

export class FlatStars {
  readonly stars = new CameraStarfieldRefiner();
  readonly tree: FlatTree;
  readonly data;
  readonly base;
  private readonly rows;
  private readonly weights: Float32Array;
  readonly dynamic: Float32Array;
  private readonly field = new StellarField();
  private readonly reserved: number;
  private fixed?: { out: FlatScene; frame: number; count: number };

  constructor(scene: Frame, params: ProceduralGalaxyParams, epoch: number) {
    const data = this.data = generateProceduralSplats(params);
    this.base = this.stars.setModel(String(epoch), data.structureCtx, data.resolvedStarLum1e6LsunR);
    this.rows = pointRows(data.splats, data.count);
    this.reserved = resolvedStarFracOf(params, data.structureCtx);
    const capacity = this.base.baseCount ? tierBudgets(params.qualityTier).octreeDynamicCap : 0;
    this.weights = new Float32Array(capacity);
    this.dynamic = new Float32Array(capacity * stride);
    this.tree = new FlatTree(scene, data);
  }

  /** Nodes the last walk went through. */ visited = 0;
  /** Most stars there is room for. */ get room() { return this.weights.length; }
  folded() { this.fixed = undefined; }

  draw(out: FlatScene, frame: number, camera: CameraState, boxes: boolean) {
    const { data, base, weights, dynamic } = this;
    const stats = this.stars.updateDynamicOctree(camera, dynamic, weights, 0, weights.length, boxes, undefined,
      USE_GAS_FIELD ? projectedFraction(camera) : 0, view => this.tree.gather(view));
    this.visited = this.tree.select(camera, 2 / Math.fround(cameraFocalPx(camera)));
    if (this.fixed?.out === out && this.fixed.frame === frame) out.marks.count = this.fixed.count;
    else {
      starList(out, frame, data.splats, this.rows.length, 0xffffffff, this.rows);
      starList(out, frame, base.baseStars, base.baseCount, 0xffffd8ad);
      this.fixed = { out, frame, count: out.marks.count };
    }
    starList(out, frame, dynamic, stats.dynamicPrimCount, 0xff9bf4b1, undefined, weights);
    if (USE_GAS_FIELD) {
      const count = this.field.project(data, camera, this.reserved);
      starList(out, frame, this.field.list, count, 0xffffb99e);
    }
    return stats;
  }
}
