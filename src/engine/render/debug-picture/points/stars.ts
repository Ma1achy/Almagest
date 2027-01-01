import { cameraFocalPx, type CameraState } from '../../camera/flight/state';
import type { UnitInterval } from '../../../../core/units';
import type { Frame, Vec3 } from '../../../../core/physics/frames/coordinates';
import type { GalaxyMade } from '../../web/galaxy-work';
import { USE_GAS_FIELD } from '../../../../makers/cosmos/galaxy/physics/galaxy-model';
import { NearShare } from '../../points/stellar/near-share';
import { StellarField } from '../../points/stellar/field';
import { stellarFrustum } from '../../../../makers/cosmos/galaxy/scene/stellar/view';
import { projectedFraction, stellarView } from '../../camera/flight/stellar';
import { resolvedStarFracOf } from '../../../../makers/cosmos/galaxy/scene/stellar/populations';
import { FIELD_CAP, smooth } from '../../../../makers/cosmos/galaxy/scene/stellar/projection';
import { CameraStarfieldRefiner } from '../../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { tierBudgets } from '../../../../makers/cosmos/galaxy/subsystems/disc-pattern';
import { STELLAR_POINT_FLOATS as stride, Word } from '../../../../makers/cosmos/galaxy/types';
import { FlatScene } from '../scene';
import { FlatTree } from '../../volume/tree/content';

export function starList(out: FlatScene, frame: number, records: Float32Array, count: number, colour: number, rows?: Uint32Array, weights?: Float32Array, start = 0, visible?: ReturnType<typeof stellarFrustum>, shown: UnitInterval = 1) {
  const marks = out.marksLayer('marks');
  if (!marks && !out.litStars) return;
  const words = out.litStars ? new Uint32Array(records.buffer, records.byteOffset, records.length) : undefined;
  if (marks) out.marks.reserve(out.marks.count + count);
  const position: Vec3 = [0, 0, 0];
  for (let j = 0; j < count; j++) {
    const i = rows ? rows[j]! : start + j;
    if (weights && weights[i]! <= 0) continue;
    const at = i * stride + Word.pos, q = i * stride + Word.quat;
    const own = records[q + 3] === 2;
    const x = records[at]! + (own ? records[q]! : 0);
    const y = records[at + 1]! + (own ? records[q + 1]! : 0);
    const z = records[at + 2]! + (own ? records[q + 2]! : 0);
    if (visible && !visible(x, y, z)) continue;
    if (words) {
      position[0] = x; position[1] = y; position[2] = z;
      out.spectra.put(frame, position, marks ? out.marks.count : 0xffffffff, (weights?.[i] ?? 1) * shown, words, i * stride);
    }
    if (marks) out.mark(frame, x, y, z, colour, 2);
  }
}

// source: stellar/field.ts, whose own list fades over the last .35 of its room. OURS, the faintest stand last in it, so a star that the room will not hold is gone by little and little as the eye turns, and none at once
const FADES_OVER = 0.35;

export const CATALOGUE_STAR = 0xffffffff;
export const OLD_STAR = 0xffffd8ad;
export const NEAR_STAR = 0xffa0a0ff;

export class FlatFirstStars {
  constructor(private readonly places: Float32Array) {}
  get catalogue() { return this.places.length / 3; }
  drawCatalogue(out: FlatScene, frame: number, most: number) {
    if (!out.marksLayer('marks')) return;
    const { places } = this, end = 3 * Math.min(most, this.catalogue);
    for (let i = 0; i < end; i += 3) out.mark(frame, places[i]!, places[i + 1]!, places[i + 2]!, OLD_STAR, 2);
  }
}

export class FlatStars {
  readonly stars = new CameraStarfieldRefiner();
  readonly tree: FlatTree;
  readonly data;
  readonly base;
  private readonly foregroundCount: number;
  private readonly weights: Float32Array;
  readonly dynamic: Float32Array;
  private readonly field = new StellarField();
  private readonly reserved: number;
    readonly catalogue: number;
  private readonly order: Uint32Array;
  private fixed?: { out: FlatScene; frame: number; first: number; end: number; pass: number; shown: number; lit: boolean; marked: boolean; view: string; from: number; to: number; lightShown: UnitInterval };

  readonly near: NearShare;
  private nearWeights = new Float32Array(0);
  private fieldWeights = new Float32Array(0);

  constructor(scene: Frame, { data, discs, stars, order }: GalaxyMade, readonly again = () => {}) {
    const { params } = data.structureCtx;
    this.near = new NearShare(data.structureCtx, scene.id, again);
    this.data = data;
    this.base = this.stars.setModel('', data.structureCtx, data.resolvedStarLum1e6LsunR, stars);
    this.foregroundCount = (data.foreground?.length ?? 0) / stride;
    this.reserved = resolvedStarFracOf(params, data.structureCtx);
    const capacity = this.base.baseCount ? tierBudgets(params.qualityTier).octreeDynamicCap : 0;
    this.weights = new Float32Array(capacity);
    this.dynamic = new Float32Array(capacity * stride);
    this.tree = new FlatTree(scene, data, discs);
    this.catalogue = this.foregroundCount + this.base.baseCount;
    this.order = order;
  }

    visited = 0;
    get room() { return this.weights.length; }

  get markCapacity() { return this.catalogue + (USE_GAS_FIELD ? FIELD_CAP : 0); }

  select(camera: CameraState, boxes: boolean) {
    const { weights, dynamic } = this;
    const stats = this.stars.updateDynamicOctree(stellarView(camera), dynamic, weights, 0, weights.length, boxes, undefined,
      USE_GAS_FIELD ? projectedFraction(camera) : 0, view => this.tree.gather(view));
    this.visited = this.tree.select(camera, 2 / Math.fround(cameraFocalPx(camera)));
    return stats;
  }

  drawCatalogue(out: FlatScene, frame: number, most: number, camera?: CameraState, lightShown: UnitInterval = 1) {
    const { marks } = out, { fixed, data, base, order, catalogue } = this, shown = Math.min(most, catalogue), first = marks.count;
    const sight = camera && stellarView(camera), view = sight?.key ?? '';
    const from = out.spectra.count, marked = out.marksLayer('marks');
    if (fixed?.out === out && fixed.view === view && fixed.lightShown === lightShown && fixed.lit === out.litStars && fixed.marked === marked && from === fixed.from && fixed.frame === frame && fixed.first === first && fixed.shown === shown && fixed.pass + 1 === marks.pass) {
      marks.count = fixed.end;
      out.spectra.count = fixed.to;
      fixed.pass = marks.pass;
      return;
    }
    const visible = sight && stellarFrustum(sight);
    if (shown < catalogue) {
      starList(out, frame, base.baseStars, Math.min(shown, order.length), OLD_STAR, order, undefined, 0, visible, lightShown);
      if (data.foreground) starList(out, frame, data.foreground, Math.max(0, shown - order.length), CATALOGUE_STAR, undefined, undefined, 0, visible, lightShown);
    } else {
      if (data.foreground) starList(out, frame, data.foreground, this.foregroundCount, CATALOGUE_STAR, undefined, undefined, 0, visible, lightShown);
      starList(out, frame, base.baseStars, base.baseCount, OLD_STAR, undefined, undefined, 0, visible, lightShown);
    }
    this.fixed = { out, frame, first, end: marks.count, view, pass: marks.pass, shown, lit: out.litStars, marked, from, to: out.spectra.count, lightShown };
  }

  drawCell(out: FlatScene, frame: number, start: number, end: number, lightShown: UnitInterval = 1) {
    starList(out, frame, this.dynamic, end - start, NEAR_STAR, undefined, this.weights, start, undefined, lightShown);
  }

  drawNear(out: FlatScene, frame: number) {
    const { near } = this, records = near.stars, count = (records?.length ?? 0) / stride;
    if (!records || !count) return;
    if (this.nearWeights.length < count) this.nearWeights = new Float32Array(2 * count);
    for (let i = 0; i < count; i++) this.nearWeights[i] = near.weight(i);
    starList(out, frame, records, count, NEAR_STAR, undefined, this.nearWeights);
  }

  drawField(out: FlatScene, frame: number, camera: CameraState, most: number) {
    if (!USE_GAS_FIELD) return;
    const count = Math.min(most, this.field.project(this.data, camera, this.reserved)), fades = FADES_OVER * most, first = Math.max(0, most - fades);
    let weights: Float32Array | undefined;
    if (count > first) {
      if (this.fieldWeights.length < count) this.fieldWeights = new Float32Array(2 * count);
      weights = this.fieldWeights.fill(1, 0, count);
      for (let i = Math.ceil(first); i < count; i++) weights[i] = smooth((most - i) / fades);
    }
    starList(out, frame, this.field.list, count, 0xffffb99e, undefined, weights, 0, stellarFrustum(stellarView(camera)));
  }
}
