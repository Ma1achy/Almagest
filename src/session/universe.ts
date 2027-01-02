import { GalaxyRecords, reportRecord } from './galaxy/records';
import { openedStage, StartPicker } from './galaxy/open';
import { succeeded } from '../core/result';
import { heard, noteFault } from '../core/workers/spawn';
import { mark } from '../core/tape/start';
import type { Start } from '../universe/starts';
export { STARTS, type Start } from '../universe/starts';
import { cameraFocalPx, type CameraState } from '../engine/render/camera/flight/state';
import type { FlyInputState } from '../engine/render/camera/flight/steering';
import { galaxyScale } from '../makers/cosmos/galaxy/scene/units';
import type { ProceduralGalaxyParams } from '../makers/cosmos/galaxy/types';
import type { ObsState } from '../makers/cosmos/galaxy/obs';
import { USUAL_UNIVERSE, seedOf } from '../core/random/universe';
import type { GalaxyChanges } from './galaxy/changes';
import type { UniverseClock } from '../universe/time/clock';
import { commonIn, sameSky, NONE, type Common } from '../universe/common';
import { galaxiesOf } from '../universe/census/causes';
import { nowIn, TODAY, type Now } from '../universe/time/now';
import type { Address, GalaxyRecord, Place, Vec3 } from '../universe/interface';
import { Pool, type Post } from '../universe/web/pool';
import type { WorkShelf } from '../engine/run/memory/shelf';
import { between, keyOf, type Seen, type SkyPicture, type SkySource, type View } from '../universe/sky';
import type { FirstSky } from '../universe/sky/opening';
import { companions, NEAR_MPC } from '../universe/catalogue/companions';
import { HOME } from '../universe/address/home';
import { SkyEpoch } from './sky/epoch';
import { SkyFlow } from './sky/flow';
export { firstDepth } from './sky/search';
import type { SkyWatch } from './sky/search';
import { addressOf } from './galaxy/address';
import { catalogueAddress } from '../universe/catalogue/address';
export { addressOf } from './galaxy/address';
import { restorePoolTiles, savePoolTiles } from './galaxy/tiles';
import { SkyCatalogue, type SkyViewState } from './sky/catalogue';
import { makeSkyEpoch, runEpochChange } from './sky/epoch-change';
import { SkyHandover, type HandoverContext } from './sky/handover';
import {
  cameraRows, emptySpacePace, eyePlace, lookCone, movePlace, planVoyage, putCamera,
  scenePositionOf, standsAt, stepVoyage, viewOf, type Axes, type Voyage,
} from './sky/motion';
import { pickGalaxy, skyTargets, type Found, type Where } from './sky/pick';
import { replaceParams, restageWith, stageFromRecord, type Change, type Stage } from './sky/stage';

export interface Host {
  readonly clock?: UniverseClock;
  readonly galaxy?: GalaxyChanges;
  readonly params: ProceduralGalaxyParams; readonly camera: CameraState;   readonly shownCamera?: CameraState | null;   readonly holdScene?: boolean; readonly obs: ObsState; qualityTier: ProceduralGalaxyParams['qualityTier'];
  markDirty(): void; markModelDirty(): void; setCameraMode(mode: 'orbit' | 'fly'): unknown;
    readonly starSystem?: { close(): void };
  readonly renderer: { universe: SkySource | null; canPrepare: boolean; freshScene?(): void; sceneState(p: ProceduralGalaxyParams): 'none' | 'made' | 'shown'; prefetchScenario?(p: ProceduralGalaxyParams): void };
}
export type { Found, Where };

export const FULL_PX = 14, FOLD = 0.6;
export { HOME };
const told = (e: unknown) => e instanceof Error ? e.message : String(e);
export const moved = movePlace;

export class Universe implements SkySource {
  get watch() { return this.survey.watch; }
  set watch(w: SkyWatch | undefined) { this.survey.follower(w); }
  get pending() {
    return !!(this.changing && !this.changing.failed || this.survey.pending || this.fetching || this.next ||
      this.skyCache.coming);
  }
  get pictured() { return this.picture.drawn; }
  get from() { return this.store.from; }

  empty = false;
  private readonly flow = new SkyFlow(() => this.host.markDirty());
  private readonly skyCache = new SkyCatalogue(this.flow);
  private readonly handover = new SkyHandover();
  private readonly picker = new StartPicker();
  private epoch: SkyEpoch;
  private changing?: Change;
  private get requested() { return nowIn(this.how, this.host.clock?.now); }
  get now() { return this.epoch.now; }
  private origin = '';
  private shipped?: (pool: Pool) => Promise<FirstSky | undefined>;
  stage!: Stage;
  private kept = new Map<string, Stage>();
  private get store() { return this.epoch.store; }
  private version = 0;
  private pool: Pool;
  private stopped = false;
  private get survey() { return this.epoch.survey; }
  get depth() { return this.pending ? this.goal : Infinity; }
  get last() { return this.survey.last; }
  get goal() { return this.survey.goal; }
  get shownTo() { return this.survey.shownTo; }
  private get next() { return this.handover.next; }
  private set next(v: Stage | null) { this.handover.next = v; }
  private get fetching() { return this.handover.fetching; }
  private voyage: Voyage | null = null;
  private destination = 0;
  private hidden = new Set<string>();
  private get picture() { return this.epoch.picture; }
  get counts() { return this.picture.counts; }
  get search() { return this.survey.status(this.store?.size ?? 0, this.picture.limited); }
  detect(limitNmgy: number) { this.survey.detect(limitNmgy); }
  get pictureKey() { return this.picture.key; }
  get surveyDepth() { return this.survey.measuredDepth; }
  set surveyDepth(depth: number | undefined) {
    this.survey.measuredDepth = depth;
    if (depth !== undefined) { this.halt(); this.handover.fold(this.handoverContext()); }
    this.host.markDirty();
  }
  listing() { return this.picture.inspect(); }
  catalogue() { return { list: this.galaxies(), view: this.view(), from: this.store.from }; }
  trouble = '';
  constructor(private readonly host: Host, make: (failed: (why: string) => void) => Post, workers = 3, readonly seed: number = USUAL_UNIVERSE, private readonly how: Common = NONE) {
    this.pool = new Pool(workers, make, { seed, causes: galaxiesOf(how) });
    this.epoch = this.skyAt(this.requested);
  }
  private get causesKey() { const causes = galaxiesOf(this.how); return causes ? JSON.stringify(causes) : ''; }
  private skyAt(now: Now) {
    return makeSkyEpoch(now, {
      pool: this.pool, obs: this.host.obs, flow: this.flow, seed: this.seed, how: this.how,
      build: this.build, causesKey: this.causesKey, shelf: this.shelf, seenAt,
      markDirty: () => this.host.markDirty(), onTrouble: why => { this.trouble = why; },
      requested: () => this.requested, keptAnswer: this.keptAnswer,
    });
  }
  private updateEpoch(now: Now) {
    const pending = this.changing;
    if (pending?.sky.now === now) return;
    if (now === this.now) {
      pending?.sky.close();
      this.changing = undefined;
      return;
    }
    if (pending && !pending.stage && !pending.failed) return;
    pending?.sky.close();
    this.survey.suspend();
    this.halt(); this.handover.reset(); this.trouble = '';
    const change: Change = { sky: this.skyAt(now), kept: new Map() };
    this.changing = change;
    runEpochChange({
      now, change, origin: this.origin, kept: this.kept, stage: this.stage,
      params: this.host.params, survey: this.survey, pool: this.pool, shipped: this.shipped,
      askRecord: (galaxy, eta) => this.askRecord(galaxy, eta), fromRecord: r => this.fromRecord(r),
      isActive: () => !this.stopped && this.changing === change, requested: () => this.requested,
      onCancel: () => { this.changing = undefined; }, onTrouble: why => { this.trouble = why; },
      markDirty: () => this.host.markDirty(),
    });
  }
  private publish(change: Change, stage: Stage) {
    const { watch, surveyDepth } = this;
    this.epoch.close();
    this.epoch = change.sky; this.changing = undefined;
    this.kept = change.kept; this.stage = stage;
    this.survey.measuredDepth = surveyDepth;
    if (watch) { watch.reset?.(); this.survey.follower(watch); }
    if (!stage.own) {
      this.replace(stage.params);
      if (this.host.renderer.sceneState(stage.params) !== 'shown') this.empty = true;
    }
    this.hidden = new Set(this.empty ? [] : [stage.key]);
    this.skyCache.clearShared(); this.version++; this.host.markDirty();
  }
  async open(at?: string, start?: Start, shipped?: (pool: Pool) => Promise<FirstSky | undefined>): Promise<void> {
    this.shipped = this.seed === USUAL_UNIVERSE && !galaxiesOf(this.how) ? shipped : undefined;
    if (this.now !== this.requested) {
      this.epoch.close();
      this.epoch = this.skyAt(this.requested);
    }
    const sky = this.now === TODAY ? this.shipped?.(this.pool) : undefined;
    if (sky) heard(sky, 'The first sky could not be loaded');
    const found = !at && (start || this.seed !== USUAL_UNIVERSE || this.how.began !== undefined || galaxiesOf(this.how) || this.now !== TODAY) ? await this.startAt(start ?? 'spiral', this.now) : null;
    if (this.stopped) return;
    if (this.now !== this.requested) return this.open(at, start, shipped);
    const destination = at ? catalogueAddress(at) : found ?? succeeded(HOME);
    if (!destination.ok) {
      this.trouble = 'message' in destination.error ? destination.error.message : 'Choose a galaxy in the catalogue';
      noteFault(this.trouble);
      return;
    }
    const address = destination.value, answer = await this.askRecord(address, this.now.eta);
    if (this.stopped) return;
    if (this.now !== this.requested) return this.open(at, start, shipped);
    if (!answer.ok) { this.trouble = reportRecord(answer.error); return; }
    const r = answer.value;
    mark('home record');
    this.origin = keyOf(address);
    this.stage = openedStage(
      r, this.origin, this.seed, at, start, !!found, this.host.obs.universeAt, this.host.params,
      this.host.galaxy, () => this.host.renderer.freshScene?.(), () => this.host.markModelDirty(),
      rec => this.fromRecord(rec), (params, key) => this.become(params, key),
    );
    const key = this.stage.key;
    if (this.stage.own) this.kept.set(key, this.stage);
    this.hidden = new Set([key]);
    this.epoch.begin(this.stage.place, sky);
    this.host.renderer.universe = this;
    this.version++; this.host.markDirty();
  }
  companions() {
    const centre = between(this.store.from, this.stage.place);
    return companions(this.store.nearby(centre, NEAR_MPC / this.now.a), this.stage.key, centre, this.stage.axes, this.now.a);
  }
  private startAt(start: Start, now = this.now) {
    return this.picker.startAt(start, now, this.pool, this.seed, this.build + this.causesKey, this.shelf, () => this.stopped);
  }
  async prepareStart(start: Start) {
    await this.picker.prepare(
      start, this.requested, this.pool, this.seed, this.build + this.causesKey, this.shelf,
      () => this.stopped, () => !!this.stage, () => this.host.renderer.canPrepare,
      (galaxy, eta) => this.askRecord(galaxy, eta), r => this.fromRecord(r),
      this.host.renderer.prefetchScenario?.bind(this.host.renderer), why => { this.trouble = why; },
    );
  }
  private keptAnswer = <T extends object>(key: unknown, make: () => Promise<T>): Promise<T> => {
    if (!this.shelf || !this.build) return make();
    return this.shelf.through(JSON.stringify([this.build + this.causesKey, this.seed, key]), make) as Promise<T>;
  };
  private replace(to: ProceduralGalaxyParams) {
    replaceParams(this.host.params, to);
    this.host.markModelDirty();
  }
  private fromRecord(r: GalaxyRecord) {
    return stageFromRecord(r, this.seed, this.host.qualityTier, this.host.galaxy);
  }
  become(to: ProceduralGalaxyParams, key: string | undefined) {
    const { obs } = this.host;
    obs.distanceMpc /= (1 + obs.redshiftZ) ** 2; obs.redshiftZ = 0;
    obs.universeAt = key;
    this.replace(to);
  }
  private build = '';
  private shelf?: WorkShelf;
  async remember(build: string, shelf: WorkShelf): Promise<void> {
    this.build = build; this.shelf = shelf;
    if (build) this.survey.keepFirst(shelf, build + this.causesKey, this.seed);
    await restorePoolTiles(this.pool, shelf, this.build + this.causesKey, this.seed, () => this.stopped);
  }
  private async keepTiles() {
    if (!this.build || !this.shelf) return;
    await savePoolTiles(this.pool, this.shelf, this.build + this.causesKey, this.seed, () => this.stopped);
  }
  close(): void {
    this.stopped = true; this.epoch.close(); this.changing?.sky.close(); this.changing = undefined; this.voyage = null; this.handover.reset();
    if (this.host.renderer.universe === this) this.host.renderer.universe = null;
    this.pool.close();
    this.host.markDirty();
  }
  get ready() { return !!this.stage; }
  elsewhere() { return seedOf(this.host.obs) !== this.seed || !sameSky(commonIn(this.host.obs), this.how) || !this.next && !this.voyage && (this.host.obs.universeAt ?? '') !== (this.stage.record ? this.origin : ''); }
  pace(): number {
    return !this.stage || !this.store || !this.empty ? 1
      : emptySpacePace(this.store.from, this.eye(), e => this.store.nearest(e), this.own(), this.unitKpc());
  }
  edited(): void { this.restage(this.stage?.record); }
  replaced(): void {
    if (!this.stage || this.next) return;
    delete this.host.obs.universeAt;
    this.restage(undefined);
  }
  private restage(record: GalaxyRecord | undefined) {
    if (!this.stage || this.next) return;
    this.changing?.sky.close();
    this.changing = undefined;
    if (record) this.host.obs.universeAt = this.stage.key;
    else delete this.host.obs.universeAt;
    this.stage = restageWith(this.stage, record, this.host.params);
    this.kept.set(this.stage.key, this.stage);
    this.version++;
  }

  private unitKpc(stage = this.stage, now = this.now) {
    return galaxyScale(stage === this.stage ? this.host.params : stage.params) * (1 + this.host.obs.redshiftZ) / now.a;
  }
  eye(stage = this.stage, now = this.now, c = this.host.camera): Place {
    return eyePlace(stage, this.unitKpc(stage, now), c);
  }
  scenePosition(at: Place): Vec3 { return scenePositionOf(this.stage, this.unitKpc(), at); }
  private rows(stage = this.stage): Axes { return cameraRows(stage, this.host.camera); }
  private view(c = this.host.camera): View { return viewOf(this.stage, this.unitKpc(), c, this.store?.from); }
  put(at: Place, rows: Axes) {
    putCamera(this.stage, this.unitKpc(), this.host.camera, at, rows);
    this.host.markDirty();
  }

  stands(p: ArrayLike<number>, unitKpc: number) {
    return this.stage ? standsAt(this.stage, this.store.from, p, unitKpc, this.now.a) : null;
  }
  private skyState(): SkyViewState {
    return {
      seed: this.seed, epoch: this.epoch, version: this.version, stage: this.stage,
      kept: this.kept, hidden: this.hidden, unitKpc: this.unitKpc(), seenAt,
    };
  }
  sky(eye: Parameters<SkySource['sky']>[0], waves: readonly number[], base: number, points?: { reach2: number }): SkyPicture {
    return this.skyCache.sky(this.skyState(), eye, waves, base, points);
  }
  flatRows() { return this.skyCache.flatRows(this.skyState()); }
  flatCatalogue() { return this.flatRows().read(); }
  private own(): Seen[] { return this.skyCache.own(this.skyState()); }
  private galaxies(): Seen[] { return this.skyCache.galaxies(this.skyState()); }

  catalogueAddress(s: Seen): string | undefined {
    if (this.store?.get(s.key) === s) return s.key;
    const { record } = this.stage.key === s.key ? this.stage : this.kept.get(s.key) ?? {};
    return record && keyOf(record.address);
  }

  tick(dt: number, input?: FlyInputState): void {
    if (!this.stage || this.stopped) return;
    const now = this.requested;
    this.updateEpoch(now);
    const change = this.changing, epoch = change?.sky ?? this.epoch;
    const stage = change ? change.stage : this.stage;
    if (!stage || now !== epoch.now) { this.flow.frame(); return; }
    if (this.voyage && !this.host.holdScene) {
      if (input && Math.abs(input.forward) + Math.abs(input.right) + Math.abs(input.up) + Math.abs(input.yawDeltaRad) + Math.abs(input.pitchDeltaRad) > 1e-4) this.voyage = null;
      else this.sail(dt);
    }
    const c = this.host.camera, enabled = this.host.obs.enableDeepField !== false;
    epoch.survey.follow(epoch.store, this.look(stage, epoch), 1 / cameraFocalPx(c), c.width * c.height, dt,
      enabled, () => { void this.keepTiles().catch(e => { if (this.epoch === epoch && this.requested === epoch.now) this.trouble = told(e); }); });
    if (change) {
      if (!epoch.ready(enabled)) return;
      this.publish(change, stage);
    }
    if (this.skyCache.tickShared()) this.host.markDirty();
    if (this.surveyDepth === undefined) this.handOver();
  }
  private look(stage = this.stage, epoch = this.epoch) {
    return lookCone(stage, this.unitKpc(stage, epoch.now), this.host.camera, epoch.store.from);
  }
  private drawn(): Seen[] { return this.skyCache.drawn(this.skyState(), this.view()); }

  private handoverContext(): HandoverContext {
    const h = this.host, r = h.renderer;
    return {
      fullPx: FULL_PX, foldShare: FOLD, holdScene: h.holdScene, cameraMode: h.camera.mode, cameraHeight: h.camera.height, flyVel: h.camera.flyVel,
      canPrepare: r.canPrepare, sceneState: p => r.sceneState(p), prefetch: p => r.prefetchScenario?.(p), hostParams: h.params,
      stage: this.stage, kept: this.kept, empty: this.empty, hidden: this.hidden, epoch: this.epoch, scaleA: this.now.a,
      view: () => this.view(), own: () => this.own(), seenAt, eye: () => this.eye(), rows: () => this.rows(), unitKpc: () => this.unitKpc(),
      edited: () => this.edited(), layGalaxy: (p, k) => { h.galaxy?.lay(p, addressOf(k)); }, closeSystem: () => { h.starSystem?.close(); },
      become: (p, k) => this.become(p, k), put: (at, rows) => this.put(at, rows), setFlyVel: v => { h.camera.flyVel = v; },
      setState: (empty, hidden, stage) => { this.empty = empty; this.hidden = hidden; if (stage) { this.stage = stage; this.origin = stage.key; } this.version++; },
      markDirty: () => h.markDirty(), record: key => this.record({ galaxy: addressOf(key) }), fromRecord: rec => this.fromRecord(rec),
      isCurrent: survey => !this.stopped && survey === this.survey && this.now === this.requested, onTrouble: why => { this.trouble = why; },
    };
  }
  private handOver() { this.handover.step(this.handoverContext()); }

  pick(x: number, y: number, c = this.host.shownCamera ?? this.host.camera): Found | null {
    if (!this.stage || !this.store) return null;
    return pickGalaxy(this.view(c), this.drawn(), this.hidden, this.now.a, x, y, c);
  }
  targets(most = 20, c = this.host.shownCamera ?? this.host.camera): (Found & { x: number; y: number; size: number; sceneAt: Vec3 })[] {
    if (!this.stage || !this.store) return [];
    return skyTargets(this.view(c), this.drawn(), this.store.from, this.now.a, at => this.scenePosition(at), most, c);
  }
  private readonly records = new GalaxyRecords();
  private askRecord(galaxy: Address, eta: number, packedFrom?: Place) {
    return this.records.ask(this.pool, this.build ? this.shelf : undefined, this.build + this.causesKey, this.seed, galaxy, eta, packedFrom);
  }
  record(where: Where, eta?: number) {
    const key = keyOf(where.galaxy), now = nowIn(this.how, this.host.clock?.now);
    const row = now === this.now ? this.store?.get(key) : undefined;
    if (eta === undefined && typeof row?.source === 'object')
      return this.askRecord(where.galaxy, now.eta, row.source.packedFrom);
    return this.askRecord(where.galaxy, eta ?? row?.eta ?? now.eta);
  }
  async prepareVisit(galaxy: Address, signal: AbortSignal): Promise<void> {
    const answer = await this.record({ galaxy });
    if (this.stopped || signal.aborted || !this.host.renderer.canPrepare || this.kept.has(keyOf(galaxy))) return;
    if (!answer.ok) { this.trouble = reportRecord(answer.error); return; }
    this.host.renderer.prefetchScenario?.(this.fromRecord(answer.value).params);
  }
  get travelling() { return !!this.voyage; }
  halt() { this.destination++; this.voyage = null; }
  async flyTo(where: Where, share = 0): Promise<Vec3 | null> {
    this.halt();
    const destination = this.destination, now = this.requested;
    const answer = await this.askRecord(where.galaxy, now.eta);
    if (this.stopped || destination !== this.destination || now !== this.requested || now !== this.now) return null;
    if (!answer.ok) { this.trouble = reportRecord(answer.error); return null; }
    const plan = planVoyage(answer.value, this.eye(), this.stage.place, this.stage.axes, this.host.camera, this.rows(), this.now.a, share);
    if ('close' in plan) return plan.close;
    this.voyage = plan.voyage;
    if (share === 1) this.sail(0);
    this.host.markDirty();
    return null;
  }
  private sail(dt: number) {
    const v = this.voyage!;
    const { deltaMpc, rows, done } = stepVoyage(v, dt);
    this.put(moved(v.from, deltaMpc), rows);
    if (done) this.voyage = null;
  }
}

export function seenAt(s: Seen, a: number): Seen {
  if (a === 1) return s;
  const k = 1 / (a * a); return { ...s, z: Math.max(0, (1 + s.z) * a - 1), ballKpc: s.ballKpc / a, discKpc: s.discKpc / a, light: s.light.map(x => x * k), dustPower: s.dustPower * k, radio: s.radio * k, xray: s.xray * k };
}
