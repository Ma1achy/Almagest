import { cameraFocalPx, type CameraState } from '../../core/camera/state';
import type { Frame } from '../../core/camera/frames';
import type { GalaxyMade } from '../galaxy-work';
import { USE_GAS_FIELD } from '../../makers/galaxy/physics/galaxy-model';
import { projectedFraction, StellarField } from '../../makers/galaxy/scene/stellar/footprint';
import { resolvedStarFracOf } from '../../makers/galaxy/scene/stellar/populations';
import { CameraStarfieldRefiner } from '../../makers/galaxy/subsystems/stars/camera-starfield';
import { tierBudgets } from '../../makers/galaxy/subsystems/disc-pattern';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../makers/galaxy/types';
import { pointRows } from '../light/lens/sky/points';
import { FlatScene } from './scene';
import { FlatTree } from '../volume/tree/content';

export function starList(out: FlatScene, frame: number, records: Float32Array, count: number, colour: number, rows?: Uint32Array, weights?: Float32Array, start = 0) {
  out.marks.reserve(out.marks.count + count);
  for (let j = 0; j < count; j++) {
    const i = rows ? rows[j]! : start + j;
    if (weights && weights[i]! <= 0) continue;
    const at = i * stride + Word.pos, q = i * stride + Word.quat;
    const own = records[q + 3] === 2;
    const x = records[at]! + (own ? records[q]! : 0);
    const y = records[at + 1]! + (own ? records[q + 1]! : 0);
    const z = records[at + 2]! + (own ? records[q + 2]! : 0);
    out.mark(frame, x, y, z, colour, 2);
  }
}

const OLD_STAR = 0xffffd8ad;
const NEAR_STAR = 0xffa0a0ff;

/** What an open galaxy shows before all of it is made: some of its own stars, at their places. */
export class FlatFirstStars {
  constructor(private readonly places: Float32Array) {}
  get catalogue() { return this.places.length / 3; }
  drawCatalogue(out: FlatScene, frame: number, most: number) {
    const { places } = this, end = 3 * Math.min(most, this.catalogue);
    for (let i = 0; i < end; i += 3) out.mark(frame, places[i]!, places[i + 1]!, places[i + 2]!, OLD_STAR, 2);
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
  /** How many stars every eye sees. */ readonly catalogue: number;
  private readonly order: Uint32Array;
  private fixed?: { out: FlatScene; frame: number; first: number; end: number; pass: number; shown: number };

  constructor(scene: Frame, { data, middles, stars, order }: GalaxyMade) {
    const { params } = data.structureCtx;
    this.data = data;
    this.base = this.stars.setModel('', data.structureCtx, data.resolvedStarLum1e6LsunR, stars);
    this.rows = pointRows(data.splats, data.count);
    this.reserved = resolvedStarFracOf(params, data.structureCtx);
    const capacity = this.base.baseCount ? tierBudgets(params.qualityTier).octreeDynamicCap : 0;
    this.weights = new Float32Array(capacity);
    this.dynamic = new Float32Array(capacity * stride);
    this.tree = new FlatTree(scene, data, middles);
    this.catalogue = this.rows.length + this.base.baseCount;
    this.order = order;
  }

  /** Nodes the last walk went through. */ visited = 0;
  /** Most stars there is room for. */ get room() { return this.weights.length; }

  /** Cuts the one tree for this eye: the cells of the near stars, and with them those of the gas and dust. */
  select(camera: CameraState, boxes: boolean) {
    const { weights, dynamic } = this;
    const stats = this.stars.updateDynamicOctree(camera, dynamic, weights, 0, weights.length, boxes, undefined,
      USE_GAS_FIELD ? projectedFraction(camera) : 0, view => this.tree.gather(view));
    this.visited = this.tree.select(camera, 2 / Math.fround(cameraFocalPx(camera)));
    return stats;
  }

  /** Of the stars that every eye sees at most so many, evenly among all. While their rows stand where the last pass left them they are not written again. */
  drawCatalogue(out: FlatScene, frame: number, most: number) {
    const { marks } = out, { fixed, data, base, order, catalogue } = this, shown = Math.min(most, catalogue), first = marks.count;
    if (fixed?.out === out && fixed.frame === frame && fixed.first === first && fixed.shown === shown && fixed.pass + 1 === marks.pass) {
      marks.count = fixed.end;
      fixed.pass = marks.pass;
      return;
    }
    if (shown < catalogue) {
      starList(out, frame, base.baseStars, Math.min(shown, order.length), OLD_STAR, order);
      starList(out, frame, data.splats, Math.max(0, shown - order.length), 0xffffffff, this.rows);
    } else {
      starList(out, frame, data.splats, this.rows.length, 0xffffffff, this.rows);
      starList(out, frame, base.baseStars, base.baseCount, OLD_STAR);
    }
    this.fixed = { out, frame, first, end: marks.count, pass: marks.pass, shown };
  }

  /** The near stars of one cell of the cut. */
  drawCell(out: FlatScene, frame: number, start: number, end: number) {
    starList(out, frame, this.dynamic, end - start, NEAR_STAR, undefined, this.weights, start);
  }

  /** The rest of its light as points for this eye. */
  drawField(out: FlatScene, frame: number, camera: CameraState, most: number) {
    if (!USE_GAS_FIELD) return;
    const count = Math.min(most, this.field.project(this.data, camera, this.reserved));
    starList(out, frame, this.field.list, count, 0xffffb99e);
  }
}
