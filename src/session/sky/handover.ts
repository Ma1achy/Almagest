import type { Result } from '../../core/result';
import type { GalaxyRecord, Place, Vec3 } from '../../universe/interface';
import { between, sceneSizes, sizeAround, type Seen, type View } from '../../universe/sky';
import { reportRecord } from '../galaxy/records';
import type { SkyEpoch } from './epoch';
import { transferFlyVelocity, type Axes } from './motion';
import type { Stage } from './stage';

export interface HandoverContext {
  fullPx: number;
  foldShare: number;
  holdScene?: boolean;
  cameraMode: 'orbit' | 'fly' | undefined;
  cameraHeight: number;
  flyVel?: Vec3;
  canPrepare: boolean;
  sceneState: (params: Stage['params']) => 'none' | 'made' | 'shown';
  prefetch?: (params: Stage['params']) => void;
  hostParams: Stage['params'];
  stage: Stage;
  kept: Map<string, Stage>;
  empty: boolean;
  hidden: Set<string>;
  epoch: SkyEpoch;
  scaleA: number;
  view: () => View;
  own: () => Seen[];
  seenAt: (s: Seen, a: number) => Seen;
  eye: () => Place;
  rows: () => Axes;
  unitKpc: () => number;
  edited: () => void;
  layGalaxy: (params: Stage['params'], key: string) => void;
  closeSystem: () => void;
  become: (params: Stage['params'], key: string | undefined) => void;
  put: (at: Place, rows: Axes) => void;
  setFlyVel: (v: Vec3) => void;
  setState: (empty: boolean, hidden: Set<string>, stage?: Stage) => void;
  markDirty: () => void;
  record: (key: string) => Promise<Result<GalaxyRecord, Parameters<typeof reportRecord>[0]>>;
  fromRecord: (r: GalaxyRecord) => Stage;
  isCurrent: (survey: SkyEpoch['survey']) => boolean;
  onTrouble: (why: string) => void;
}

export class SkyHandover {
  next: Stage | null = null;
  fetching = '';

  reset() {
    this.fetching = '';
    this.next = null;
  }

  fold(ctx: HandoverContext) {
    if (ctx.empty && !ctx.hidden.size) return;
    ctx.setState(true, new Set());
    ctx.markDirty();
  }

  show(ctx: HandoverContext) {
    if (!ctx.empty && ctx.hidden.has(ctx.stage.key)) return;
    if (ctx.sceneState(ctx.hostParams) !== 'shown') return;
    ctx.setState(false, new Set([ctx.stage.key]));
    ctx.markDirty();
  }

  step(ctx: HandoverContext) {
    if (ctx.holdScene) return;
    if (ctx.cameraMode !== 'fly') {
      this.reset();
      if (ctx.empty || !ctx.hidden.has(ctx.stage.key)) this.show(ctx);
      return;
    }
    if (this.next) {
      const view = ctx.view(), from = ctx.epoch.store.from;
      const size = (s: Stage) => sizeAround(view, ctx.seenAt(s.seen, ctx.scaleA), between(from, s.place));
      if (size(this.next) > size(ctx.stage)) this.arrive(ctx);
      else this.next = null;
      return;
    }
    const most = ctx.fullPx * ctx.cameraHeight / 1000, v = ctx.view();
    const candidates = ctx.own();
    for (const s of ctx.epoch.store.nearby(v.eye, 0, v.focal / most)) {
      if (s.key !== ctx.stage.key && !ctx.kept.has(s.key)) candidates.push(s);
    }
    const { ownPx: own, best, bestPx } = sceneSizes(v, candidates, ctx.stage.key, most);
    if (best && bestPx > 1.3 * own) { this.fetch(ctx, best); return; }
    if (ctx.empty ? own > most : own >= ctx.foldShare * most) this.show(ctx);
    else this.fold(ctx);
  }

  private fetch(ctx: HandoverContext, key: string) {
    if (this.fetching === key) return;
    const before = ctx.kept.get(key);
    if (before) { this.fetching = ''; this.next = before; this.prepare(ctx); return; }
    this.fetching = key;
    const survey = ctx.epoch.survey;
    ctx.record(key).then(answer => {
      if (this.fetching !== key || !ctx.isCurrent(survey)) return;
      this.fetching = '';
      if (!answer.ok) { ctx.onTrouble(reportRecord(answer.error)); ctx.markDirty(); return; }
      this.next = ctx.fromRecord(answer.value);
      this.prepare(ctx);
    }).catch((e: unknown) => {
      if (!ctx.isCurrent(survey) || this.fetching !== key) return;
      this.fetching = '';
      ctx.onTrouble(`${key} was not made: ${e instanceof Error ? e.message : e}`);
    });
  }

  private prepare(ctx: HandoverContext) {
    if (ctx.canPrepare) ctx.prefetch?.(this.next!.params);
    ctx.markDirty();
  }

  private arrive(ctx: HandoverContext) {
    const n = this.next!;
    if (ctx.canPrepare && ctx.sceneState(n.params) === 'none') { ctx.prefetch?.(n.params); return; }
    const at = ctx.eye(), rows = ctx.rows(), old = ctx.unitKpc();
    const speed = ctx.flyVel ?? [0, 0, 0], from = ctx.stage.axes;
    this.next = null;
    if (JSON.stringify(ctx.hostParams) !== JSON.stringify(ctx.stage.params)) ctx.edited();
    ctx.layGalaxy(n.params, n.key);
    ctx.closeSystem();
    const empty = ctx.sceneState(n.params) !== 'shown';
    const hidden = new Set(empty ? [] : [n.key]);
    ctx.become(n.params, n.record ? n.key : undefined);
    ctx.setState(empty, hidden, n);
    ctx.epoch.companions(n.place);
    const k = old / ctx.unitKpc();
    ctx.put(at, rows);
    ctx.setFlyVel(transferFlyVelocity(speed, from, n.axes, k));
  }
}
