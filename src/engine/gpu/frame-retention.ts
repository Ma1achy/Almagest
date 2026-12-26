import { InputSnapshot } from '../../core/input-snapshot';
import { displayGraph, type FrameContext } from './frame-graph';

class Inputs {
  last?: readonly unknown[];

  match(keep: boolean, ...values: unknown[]) {
    const before = this.last;
    this.last = keep ? values : undefined;
    return keep && !!before && before.length === values.length && values.every((v, i) => Object.is(v, before[i]));
  }
}

export interface FrameInputs {
  meter: Float32Array; obs: number; march: number; optics: number; sky: number; volume: Float32Array | null; clips: number;
  splats: number; fieldStars: number; near: string; nearList?: Float32Array; membersAt: number;
  lut: string; lines: string; bend: Float32Array | null;
  field: string; cone: string; mean: string;
  edits: number; index: number; placed: boolean; view: readonly unknown[];
}

export class FrameRetention {
  private tiles = new Inputs();
  private fields = new Inputs();
  private layer = new Inputs();
  private front = new Inputs();
  private picture = new Inputs();
  private camera = new InputSnapshot();
  private meter = new InputSnapshot();
  private volumeInputs = new InputSnapshot<Float32Array | null>();
  private volume?: string;
  private rows?: number;
  private canHold = false;
  private lastVolume?: string;
  private lastRows?: number;

  inspect(ctx: FrameContext) {
    return { marched: ctx.marched, deposited: ctx.deposited, lod: ctx.lodDispatches.length,
      tiles: ctx.reuseTiles, fields: ctx.reuseFields, layer: ctx.reuseLayer, front: ctx.reuseFront,
      inputs: { tiles: this.tiles.last, fields: this.fields.last, layer: this.layer.last, front: this.front.last } };
  }

  reset(ctx: FrameContext) {
    this.tiles.match(false);
    this.fields.match(false);
    this.layer.match(false);
    this.front.match(false);
    this.picture.match(false);
    this.canHold = ctx.reuseTiles = ctx.reuseFields = ctx.reuseLayer = ctx.reuseFront = false;
  }

  prepare(ctx: FrameContext, x: FrameInputs, refine: boolean, simple: boolean) {
    const { b, telescope } = ctx, { body, items, dustVolume: dust } = b;
    ctx.reuseTiles = this.tiles.match(!dust.bentRays, x.obs, x.optics, x.splats, x.fieldStars,
      x.membersAt, x.near, x.nearList, dust.flows.version, x.lut, x.lines, x.bend, telescope?.activePyramid, telescope?.cannot, telescope?.layerCount,
      ctx.activeSlots, b.clearBg, b.cullCountPipe, b.cullBg, b.prefixBg, b.scatterBg, b.shortSortBg, b.sortBg,
      dust.dustEmit) && !ctx.lodDispatches.length;
    ctx.reuseFields = this.fields.match(true, x.obs, x.sky, x.field, x.cone, x.mean, ctx.tileField,
      b.fieldTestsBg, b.fieldKnotsBg, b.skyCellsBg);
    const hasLayer = !!body.scene || items.on;
    const f = body.frame;
    const sameCamera = !hasLayer || !this.camera.changed([x.view, body.at, f?.balls, f?.sources, f?.pairs, f?.cover]);
    const ready = !hasLayer || (!body.partsWaited && !body.suns?.views.due && !body.life && !dust.bentRays && !body.loose &&
      body.land.ready && items.ready && !items.shades && x.placed);
    ctx.reuseLayer = this.layer.match(ready, body.scene, body.scene?.time, body.parts, body.hazeShadows,
      body.land.version, body.gas?.version, body.light, body.dist, body.through, x.edits, x.index, items.on,
      items.layer.light, items.layer.dist, items.layer.through) && refine && sameCamera;
    const vt = dust.vt;
    this.volume = vt?.version;
    this.rows = vt?.rowVersion;
    const sameVolume = !this.volumeInputs.changed(x.volume) && this.volume === this.lastVolume && this.rows === this.lastRows;
    const stable = simple && !dust.making && !dust.bentRays && !dust.farSky.on && !dust.flows.active &&
      (!vt || vt.settled && !vt.carries && !vt.studied);
    ctx.reuseFront = this.front.match(stable, x.obs, x.march, x.clips, body.front,
      dust.dustEmit, b.rasterBg) && sameVolume && ctx.reuseLayer && ctx.reuseTiles;
    const sameMeter = !this.meter.changed([x.meter.subarray(0, 4), x.meter.subarray(5)]);
    this.canHold = this.picture.match(stable && !telescope?.pending && !telescope?.activePyramid && !telescope?.hasWings,
      x.march, x.clips, telescope?.planKey, telescope?.result, b.look?.version, b.skyDisplayBg,
      b.sceneTilesBg, b.rasterBg) && sameMeter && sameVolume && refine && ctx.reuseTiles && ctx.reuseFields &&
      (!hasLayer || ctx.reuseLayer && ctx.reuseFront);
  }

  execute(enc: GPUCommandEncoder, ctx: FrameContext, hold: () => boolean) {
    const mask = this.passes(enc, ctx, hold);
    const vt = ctx.b.dustVolume.vt;
    this.lastVolume = vt?.version;
    this.lastRows = vt?.rowVersion;
    return mask;
  }

  private passes(enc: GPUCommandEncoder, ctx: FrameContext, hold: () => boolean) {
    if (!this.canHold && !ctx.reuseFront) return displayGraph.execute(enc, ctx);
    const mask = displayGraph.execute(enc, ctx, { through: 'dust-volume' });
    const vt = ctx.b.dustVolume.vt;
    const same = ctx.deposited === false && this.volume === vt?.version && this.rows === vt?.rowVersion;
    if (!same) ctx.reuseFront = false;
    if (same && this.canHold && ctx.marched === false && !ctx.lack?.none && hold()) return mask;
    ctx.between?.();
    return mask | displayGraph.execute(enc, ctx, { after: 'dust-volume' });
  }
}
