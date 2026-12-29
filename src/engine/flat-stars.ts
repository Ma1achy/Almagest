import { cameraFocalPx, type CameraState } from '../core/camera';
import type { Frame } from '../core/frames';
import { generateGalaxyScene } from '../makers/galaxy/procedural';
import { USE_GAS_FIELD } from '../makers/galaxy/physics/galaxy-model';
import { projectedFraction, StellarField } from '../makers/galaxy/scene/stellar-footprint';
import { resolvedStarFracOf } from '../makers/galaxy/scene/populations';
import { CameraStarfieldRefiner } from '../makers/galaxy/subsystems/camera-starfield';
import { tierBudgets } from '../makers/galaxy/subsystems/disc-pattern';
import { SOURCE_FLOATS, POINT_PRECISE, POINT_WORDS, PointWord, type ProceduralGalaxyParams } from '../makers/galaxy/types';
import { packPoints, splitSources, stagePoints } from '../makers/galaxy/subsystems/points';
import { FlatScene } from './flat-scene';
import { FlatTree } from './volume/flat-tree';

function starList(out: FlatScene, frame: number, points: Uint32Array, colour: number, weights?: Float32Array) {
  const records = new Float32Array(points.buffer, points.byteOffset, points.length);
  out.marks.reserve(out.marks.count + points.length / POINT_WORDS);
  for (let i = 0, o = 0; o < points.length; i++, o += POINT_WORDS) {
    if (weights && weights[i]! <= 0) continue;
    const at = o + PointWord.pos, q = o + PointWord.reference;
    const own = points[o + PointWord.meta]! & POINT_PRECISE;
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
  private readonly model: Float32Array;
  private readonly weights: Float32Array;
  private readonly sources: Float32Array;
  private readonly dynamic: Uint32Array<ArrayBuffer>;
  private readonly field = new StellarField();
  private readonly reserved: number;
  private fixed?: { out: FlatScene; frame: number; count: number };

  constructor(scene: Frame, params: ProceduralGalaxyParams, epoch: number) {
    const data = this.data = generateGalaxyScene(params);
    const { baseStars, baseCount } = this.stars.setModel(String(epoch), data.structureCtx, data.resolvedStarLum1e6LsunR);
    this.base = stagePoints(baseStars, 0, baseCount).slice();
    this.model = splitSources(data.sources, data.count).points;
    this.reserved = resolvedStarFracOf(params, data.structureCtx);
    const capacity = baseCount ? tierBudgets(params.qualityTier).octreeDynamicCap : 0;
    this.weights = new Float32Array(capacity);
    this.sources = new Float32Array(capacity * SOURCE_FLOATS);
    this.dynamic = new Uint32Array(capacity * POINT_WORDS);
    this.tree = new FlatTree(scene, data);
  }

  /** Nodes the last walk went through. */ visited = 0;
  /** Most stars there is room for. */ get room() { return this.weights.length; }
  folded() { this.fixed = undefined; }

  dynamicPoints(count: number) { return this.dynamic.subarray(0, count * POINT_WORDS); }

  draw(out: FlatScene, frame: number, camera: CameraState, boxes: boolean) {
    const { data, base, weights, dynamic } = this;
    const stats = this.stars.updateDynamicOctree(camera, this.sources, weights, 0, weights.length, boxes, undefined,
      USE_GAS_FIELD ? projectedFraction(camera) : 0, view => this.tree.gather(view));
    this.visited = this.tree.select(camera, 2 / Math.fround(cameraFocalPx(camera)));
    if (this.fixed?.out === out && this.fixed.frame === frame) out.marks.count = this.fixed.count;
    else {
      starList(out, frame, stagePoints(this.model, 0, this.model.length / SOURCE_FLOATS), 0xffffffff);
      starList(out, frame, base, 0xffffd8ad);
      this.fixed = { out, frame, count: out.marks.count };
    }
    if (stats.pointsChanged) packPoints(dynamic, this.sources, 0, stats.dynamicPrimCount);
    starList(out, frame, this.dynamicPoints(stats.dynamicPrimCount), 0xff9bf4b1, weights);
    if (USE_GAS_FIELD) {
      const count = this.field.project(data, camera, this.reserved);
      starList(out, frame, stagePoints(this.field.list, 0, count), 0xffffb99e);
    }
    return stats;
  }
}
