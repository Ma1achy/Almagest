import { GalaxyRecords, reportRecord } from './galaxy/records';
import { type StartFault } from './galaxy/start';
import { attemptAsync, succeeded, type Result } from '../core/result';
import { heard, noteFault } from '../core/spawn';
import { gone } from '../journey/gone';
import { KINDS } from '../universe/census/galaxy';
import { skyMean } from './sky/mean';
import { mark } from '../core/start';
import { firstGalaxy, type Start } from './galaxy/start';
export { STARTS, type Start } from './galaxy/start';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, enterFlyFromOrbit, mat3ToQuat, type CameraState, type FlyInputState } from '../core/camera/state';
import type { Galaxy } from '../universe/census/galaxy';
import { stellarBudget } from '../makers/galaxy/physics/galaxy-model';
import { galaxyScale } from '../makers/galaxy/scene/units';
import { SCENE_RD } from '../core/math/dynamics-units';
import type { ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { ObsState } from '../makers/galaxy/obs';
import { USUAL_UNIVERSE, seedOf } from '../core/random/universe';
import type { GalaxyChanges } from './galaxy/changes';
import type { UniverseClock } from '../universe/time/clock';
import { drawnSeed } from '../universe/address';
import { commonIn, galaxiesOf, sameSky, NONE, type Common } from '../universe/common';
import { zOfEta } from '../universe/time/cosmology';
import { nowIn, TODAY, type Now } from '../universe/time/now';
import type { Address, GalaxyRecord, Place, Vec3 } from '../universe/interface';
import { Pool, type Post } from '../universe/web/pool';
import type { Shelf } from '../engine/memory/shelf';
import { axesOf, ballShare, between, keyOf, pickSpot, plainLight, sceneSizes, sizeAround, spots, type Seen, type SkyPicture, type SkySource, type Spot, type View } from '../universe/sky';
import type { FirstSky } from '../universe/sky/opening';
import { companions, NEAR_MPC } from '../universe/catalogue/companions';
import { HOME } from '../universe/address/home';
import { FlatCatalogue } from '../universe/catalogue/rows';
import { SkyEpoch } from './sky/epoch';
import { SkyFlow } from './sky/flow';
export { firstDepth } from './sky/search';
import { divideSky } from './sky/picture';
import type { SkyWatch } from './sky/search';
import { addressOf, catalogueAddress, galaxyScene } from './galaxy/scene';
export { addressOf } from './galaxy/scene';

export interface Host {
  readonly clock?: UniverseClock;
  readonly galaxy?: GalaxyChanges;
  readonly params: ProceduralGalaxyParams; readonly camera: CameraState;   readonly shownCamera?: CameraState | null;   readonly holdScene?: boolean; readonly obs: ObsState; qualityTier: ProceduralGalaxyParams['qualityTier'];
  markDirty(): void; markModelDirty(): void; setCameraMode(mode: 'orbit' | 'fly'): unknown;
    readonly starSystem?: { close(): void };
  readonly renderer: { universe: SkySource | null; canPrepare: boolean; freshScene?(): void; sceneState(p: ProceduralGalaxyParams): 'none' | 'made' | 'shown'; prefetchScenario?(p: ProceduralGalaxyParams): void };
}
export interface Where { galaxy: Address }
export interface Found { where: Where; key: string; name: [hi: number, lo: number]; kind: string; /** Mpc. */ distance: number; z: number; suns: number }

/** Half-light radius on the picture, pixels at 1000 high, at which a galaxy is drawn in full, and the share of it at which it folds back. */
export const FULL_PX = 14, FOLD = 0.6;
export { HOME };
const told = (e: unknown) => e instanceof Error ? e.message : String(e);
export const moved = (p: Place, mpc: ArrayLike<number>): Place => {
  const o = p.offset.map((x, i) => x + mpc[i]! * 1e6), c = o.map(x => Math.round(x / 1e6));
  return { cell: p.cell.map((x, i) => x + c[i]!) as Vec3, offset: o.map((x, i) => x - c[i]! * 1e6) as Vec3 };
};
type Axes = [Vec3, Vec3, Vec3];
const offsetMpc = (a: Axes, p: ArrayLike<number>, unitKpc: number) =>
  [0, 1, 2].map(i => unitKpc / 1000 * (p[0]! * a[0][i]! + p[1]! * a[1][i]! + p[2]! * a[2][i]!));
const PLAIN: Axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a) || 1; return a.map(x => x / n) as Vec3; };
const smooth = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (10 - 15 * t + 6 * t * t); };

interface Stage { record?: GalaxyRecord; key: string; place: Place; axes: Axes; params: ProceduralGalaxyParams; seen: Seen;   own: boolean }
interface Change { sky: SkyEpoch; stage?: Stage; kept: Map<string, Stage>; failed?: boolean }
interface Voyage { from: Place; to: Place; near: number; stop: number; rows: Axes; u: number; seconds: number; key: string }

export class Universe implements SkySource {
  get watch() { return this.survey.watch; }
  set watch(w: SkyWatch | undefined) { this.survey.follower(w); }
  get pending() {
    return !!(this.changing && !this.changing.failed || this.survey.pending || this.fetching || this.next ||
      this.shared?.coming);
  }
  get pictured() { return this.picture.drawn; }
  get from() { return this.store.from; }

  empty = false;
  private readonly flow = new SkyFlow(() => this.host.markDirty());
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
  private next: Stage | null = null; private fetching = '';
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
    if (depth !== undefined) { this.halt(); this.fold(); }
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
    const epoch = new SkyEpoch(now, this.pool, this.host.obs, this.flow, now === TODAY ? undefined : s => seenAt(s, now.a),
      () => this.host.markDirty(), why => { this.trouble = why; }, () => this.requested, this.keptAnswer,
      async magnitude => {
        const row = now === TODAY && !galaxiesOf(this.how) ? skyMean(this.seed, magnitude) : undefined;
        const mean = row ?? await this.keptAnswer(['mean', now.eta, magnitude], () => this.pool.to(0).mean({ magnitude }));
        mark('sky mean');
        return mean;
      });
    if (this.build && this.shelf) epoch.survey.keepFirst(this.shelf, this.build + this.causesKey, this.seed);
    return epoch;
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
    this.halt(); this.fetching = ''; this.next = null; this.trouble = '';
    const change: Change = { sky: this.skyAt(now), kept: new Map() };
    this.changing = change;
    const keys = [...new Set([this.origin, ...this.kept.keys()])];
    Promise.all(keys.map(key => this.askRecord(addressOf(key), now.eta))).then(answers => {
      if (this.stopped || this.changing !== change) return;
      if (this.requested !== now) {
        change.sky.close(); this.changing = undefined; this.host.markDirty(); return;
      }
      const records: GalaxyRecord[] = [];
      for (const answer of answers) {
        if (!answer.ok) { change.failed = true; this.trouble = reportRecord(answer.error); this.host.markDirty(); return; }
        records.push(answer.value);
      }
      for (const [i, key] of keys.entries()) {
        const old = this.kept.get(key);
        if (old) change.kept.set(key, { ...old, place: records[i]!.place });
      }
      const record = records[0]!;
      if (this.stage.own) {
        const params = structuredClone(this.host.params);
        change.stage = { ...this.stage, record: this.stage.record ? record : undefined, place: record.place, params, seen: guest(this.stage.key, params) };
        change.kept.set(change.stage.key, change.stage);
      } else change.stage = this.fromRecord(record);
      change.sky.survey.inherit(this.survey);
      change.sky.begin(change.stage.place, now === TODAY ? this.shipped?.(this.pool) : null);
      this.host.markDirty();
    }).catch((e: unknown) => {
      if (this.stopped || this.changing !== change) return;
      change.failed = true;
      if (this.requested === now) this.trouble = told(e);
      this.host.markDirty();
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
    this.shared = null; this.version++; this.host.markDirty();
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
    const key = keyOf(r.address);
    if (start && found) {
      this.host.renderer.freshScene?.();
      this.become(this.fromRecord(r).params, this.origin);
    } else if (at && (this.host.obs.universeAt !== this.origin || this.host.params.seed !== drawnSeed(this.seed, r.address))) {
      this.become(this.fromRecord(r).params, this.origin);
    }
    const params = structuredClone(this.host.params);
    this.stage = at || start && found ? this.stageOf(r, key, params) : { key, place: r.place, axes: PLAIN, params, own: true, seen: guest(key, params) };
    if (at) {
      this.fromRecord(r);
      if (this.host.galaxy?.lay(this.host.params, r.address)) { this.host.markModelDirty(); this.stage = { ...this.stage, params: structuredClone(this.host.params), own: true }; }
    }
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
  private starting?: { key: string; address: Promise<Result<Address, StartFault>> };
  private async findStart(start: Start, now: Now): Promise<Result<Address, StartFault>> {
    const key = JSON.stringify([this.build + this.causesKey, this.seed, ['start', now.eta, start]]);
    const saved = this.build && await this.shelf?.take(key) as Address | undefined;
    if (saved) return succeeded(saved);
    const result = await firstGalaxy(start, now, wish => this.pool.to(0).pick(wish), () => this.stopped);
    if (result.ok && this.build) this.shelf?.give(key, result.value);
    return result;
  }
  private startAt(start: Start, now = this.now) {
    const key = `${now.eta}|${start}`;
    if (this.starting?.key !== key) this.starting = {
      key,
      address: this.findStart(start, now),
    };
    return this.starting.address;
  }
  async prepareStart(start: Start) {
    mark('preview');
    const now = this.requested, galaxy = await this.startAt(start, now);
    mark('picked');
    if (this.stopped) return;
    if (!galaxy.ok) { noteFault(galaxy.error.message); return; }
    const answer = await this.askRecord(galaxy.value, now.eta);
    mark('galaxy record');
    if (this.stopped || this.stage || !this.host.renderer.canPrepare) return;
    if (!answer.ok) { this.trouble = reportRecord(answer.error); return; }
    this.host.renderer.prefetchScenario?.(this.fromRecord(answer.value).params);
  }
  private keptAnswer = <T extends object>(key: unknown, make: () => Promise<T>): Promise<T> => {
    if (!this.shelf || !this.build) return make();
    return this.shelf.through(JSON.stringify([this.build + this.causesKey, this.seed, key]), make) as Promise<T>;
  };
  private replace(to: ProceduralGalaxyParams) {
    const { params } = this.host;
    for (const k of Object.keys(params) as (keyof ProceduralGalaxyParams)[]) delete params[k];
    Object.assign(params, structuredClone(to));
    this.host.markModelDirty();
  }
  private fromRecord(r: GalaxyRecord) {
    const params = galaxyScene(r.galaxy as Galaxy, drawnSeed(this.seed, r.address), this.host.qualityTier, r.eta);
    this.host.galaxy?.remember(r.address, params);
    const changed = !!this.host.galaxy?.lay(params, r.address), stage = this.stageOf(r, keyOf(r.address), params);
    return changed ? { ...stage, own: true, seen: guest(stage.key, params) } : stage;
  }
  become(to: ProceduralGalaxyParams, key: string | undefined) {
    const { obs } = this.host;
    obs.distanceMpc /= (1 + obs.redshiftZ) ** 2; obs.redshiftZ = 0;
    obs.universeAt = key;
    this.replace(to);
  }
  private build = '';
  private shelf?: Shelf;
  async remember(build: string, shelf: Shelf): Promise<void> {
    this.build = build; this.shelf = shelf;
    if (build) this.survey.keepFirst(shelf, build + this.causesKey, this.seed);
    await Promise.all(Array.from({ length: this.pool.size }, async (_, i) => {
      const saved = await shelf.take(this.nameOf(i)) as { tiles: Uint8Array<ArrayBuffer> } | undefined;
      if (!saved || this.stopped) return;
      const reply = await attemptAsync(() => this.pool.to(i).load(saved.tiles.buffer), cause => ({ kind: 'worker', cause }));
      if (!reply.ok) noteFault('Could not restore saved galaxies', String(reply.error.cause));
      else if (!reply.value.ok) noteFault(reply.value.error.message);
    }));
  }
  private nameOf(i: number) { return `${this.build}${this.causesKey}|universe|${this.seed}|${i} of ${this.pool.size}`; }
  private async keepTiles() {
    if (!this.build || !this.shelf) return;
    for (let i = 0; i < this.pool.size && !this.stopped; i++) this.shelf.give(this.nameOf(i), { tiles: new Uint8Array(await this.pool.to(i).save()) });
  }
  close(): void {
    this.stopped = true; this.epoch.close(); this.changing?.sky.close(); this.changing = undefined; this.voyage = null; this.next = null;
    if (this.host.renderer.universe === this) this.host.renderer.universe = null;
    this.pool.close();
    this.host.markDirty();
  }
  get ready() { return !!this.stage; }
  elsewhere() { return seedOf(this.host.obs) !== this.seed || !sameSky(commonIn(this.host.obs), this.how) || !this.next && !this.voyage && (this.host.obs.universeAt ?? '') !== (this.stage.record ? this.origin : ''); }
  pace(): number {
    if (!this.stage || !this.store || !this.empty) return 1;
    const eye = between(this.store.from, this.eye());
    let least = this.store.nearest(eye);
    for (const s of this.own()) least = Math.min(least, Math.hypot(s.at[0] - eye[0], s.at[1] - eye[1], s.at[2] - eye[2]));
    return Math.max(1, Math.min(1e6, least * 1000 / this.unitKpc() / 45));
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
    this.stage = { ...this.stage, record, params: structuredClone(this.host.params), seen: { ...guest(this.stage.key, this.host.params), at: this.stage.seen.at }, own: true };
    this.kept.set(this.stage.key, this.stage);
    this.version++;
  }
  private stageOf(r: GalaxyRecord, key: string, params: ProceduralGalaxyParams): Stage {
    return { record: r, key, place: r.place, axes: axesOf(r.axis, r.turn), params, own: false, seen: guest(key, params, r) };
  }

  private unitKpc(stage = this.stage, now = this.now) {
    return galaxyScale(stage === this.stage ? this.host.params : stage.params) * (1 + this.host.obs.redshiftZ) / now.a;
  }
  eye(stage = this.stage, now = this.now, c = this.host.camera): Place {
    return moved(stage.place, offsetMpc(stage.axes, cameraEye(c), this.unitKpc(stage, now)));
  }
  scenePosition(at: Place): Vec3 {
    const d = between(this.stage.place, at), k = 1000 / this.unitKpc();
    return this.stage.axes.map(x => k * dot(x, d)) as Vec3;
  }
  private rows(stage = this.stage): Axes {
    const r = cameraRotationMatrix(this.host.camera), a = stage.axes;
    return [0, 3, 6].map(o => [0, 1, 2].map(i => r[o]! * a[0][i]! + r[o + 1]! * a[1][i]! + r[o + 2]! * a[2][i]!)) as Axes;
  }
  private view(c = this.host.camera): View {
    const eye = this.store ? between(this.store.from, this.eye(this.stage, this.now, c)) : [0, 0, 0] as Vec3;
    return { width: c.width, height: c.height, focal: cameraFocalPx(c), rotation: cameraRotationMatrix(c), axes: this.stage.axes, eye };
  }
  put(at: Place, rows: Axes) {
    const c = this.host.camera, a = this.stage.axes;
    if (c.mode !== 'fly') enterFlyFromOrbit(c);
    c.flyPos = this.scenePosition(at);
    const q = rows.map(r => a.map(x => dot(r, x)));
    c.flyQuat = mat3ToQuat(q.flat()); c.place = undefined; c.aim = undefined; c.goToFlight = null;
    c.flyBankRad = bank(q as Axes);
    this.host.markDirty();
  }

  stands(p: ArrayLike<number>, unitKpc: number) {
    if (!this.stage) return null;
    const a = this.stage.axes, from = between(this.store.from, this.stage.place);
    const off = offsetMpc(a, p, unitKpc / this.now.a), zero = between({ cell: [0, 0, 0], offset: [0, 0, 0] }, this.stage.place);
    return { axes: a, at: from.map((x, i) => x + off[i]!) as Vec3, place: zero.map((x, i) => x + off[i]!) as Vec3 };
  }
  sky(eye: Parameters<SkySource['sky']>[0], waves: readonly number[], base: number, points?: { reach2: number }): SkyPicture {
    const a = this.stage.axes, k = eye.unitKpc / this.now.a / 1000;
    const at = moved(this.stage.place, offsetMpc(a, eye.position, eye.unitKpc / this.now.a));
    const v: View = { ...eye, axes: a, eye: this.store ? between(this.store.from, at) : [0, 0, 0] };
    const list = this.galaxies(), split = this.share(v.eye, eye.focal, !!points);
    const key = [this.seed, this.now.eta, this.seen!.version, this.version, this.stage.key, k, points?.reach2, ...waves].join('/');
    const frame = points && { key, middle: between(this.store.from, this.stage.place), unitMpc: k, reach2: points.reach2 };
    return this.picture.draw(v, list, split, this.hidden, waves, base, this.survey.unfound.light(waves), this.survey.reference, this.survey.limits.bytes, frame);
  }
  private shared: (ReturnType<typeof divideSky> & { key: string; at: number }) | null = null;
  private turn = 0;
  private share(eye: Vec3, focal: number, points: boolean) {
    const list = this.galaxies(), own = this.seen!.own, of = [this.seed, this.now.eta, this.version, this.seen!.version, ...eye, focal, this.shownTo, points].join('/'), old = this.shared, now = this.flow.nowMs();
    if (old && old.key.startsWith(of + '#') && (!old.coming || now - old.at < 8)) return old;
    const split = divideSky(list, this.store, own, this.seen!.held, this.hidden, eye, focal, this.shownTo, points);
    return this.shared = { key: `${of}#${split.coming ? this.turn++ : 'settled'}`, at: now, ...split };
  }
  private flat?: FlatCatalogue;
  flatRows() {
    const scale = 1000 / this.unitKpc(), store = this.store;
    const frame = [this.seed, this.now.eta, this.version, this.stage.key, scale].join('/');
    if (this.flat?.frame !== frame || this.flat.version !== store.version)
      this.flat = new FlatCatalogue(this.epoch.scheduleMarkers, store.version, frame, store.snapshot(),
        this.own(), this.hidden, between(this.stage.place, store.from), this.stage.axes, scale, this.survey.limits.bytes);
    return this.flat;
  }
  flatCatalogue() { return this.flatRows().read(); }
  private own(): Seen[] { return [...new Set([...this.kept.values(), this.stage])].map(s => ({ ...seenAt(s.seen, this.now.a), at: between(this.store.from, s.place) })); }
  private seen: { version: number; of: number; stages: string; list: Seen[]; own: number; held: number[] } | null = null;
  private galaxies(): Seen[] {
    const store = this.store, of = this.version, stages = [...this.kept.keys(), this.stage.key].join(), old = this.seen;
    if (old && old.of === of && old.stages === stages && (old.version === store.version)) return old.list;
    const own = this.own(), keys = new Set(own.map(s => s.key)), list = [...own], held: number[] = [];
    store.list.forEach((s, i) => { if (!keys.has(s.key)) { list.push(s); held.push(i); } });
    this.seen = { version: store.version, of, stages, list, own: own.length, held };
    return list;
  }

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
    if (this.shared?.coming) {
      if (this.flow.nowMs() >= this.shared.fadeUntilMs) this.shared = null;
      this.host.markDirty();
    }
    if (this.surveyDepth === undefined) this.handOver();
  }
  private look(stage = this.stage, epoch = this.epoch) {
    const at = this.eye(stage, epoch.now), c = this.host.camera;
    return { at, eye: between(epoch.store.from, at), axis: this.rows(stage)[2].map(x => -x) as Vec3, half: Math.min(Math.PI, Math.atan(Math.hypot(c.width, c.height) / 2 / cameraFocalPx(c))) };
  }
  private drawn(): Seen[] { const v = this.view(), w = this.share(v.eye, v.focal, true), rows = new Set(w.rows); return this.galaxies().filter((s, i) => w.weights[i]! > 0 || rows.has(s) || this.hidden.has(s.key)); }

  private limitPx() { return FULL_PX * this.host.camera.height / 1000; }
  private handOver() {
    if (this.host.holdScene) return;
    if (this.host.camera.mode !== 'fly') {
      this.next = null; this.fetching = '';
      if (this.empty || !this.hidden.has(this.stage.key)) this.show();
      return;
    }
    if (this.next) {
      const view = this.view(), from = this.store.from, size = (s: Stage) => sizeAround(view, seenAt(s.seen, this.now.a), between(from, s.place));
      if (size(this.next) > size(this.stage)) this.arrive(); else this.next = null;
      return;
    }
    const most = this.limitPx(), v = this.view();
    const candidates = this.own();
    for (const s of this.store.nearby(v.eye, 0, v.focal / most))
      if (s.key !== this.stage.key && !this.kept.has(s.key)) candidates.push(s);
    const { ownPx: own, best, bestPx } = sceneSizes(v, candidates, this.stage.key, most);
    if (best && bestPx > 1.3 * own) { this.fetch(best); return; }
    if (this.empty ? own > most : own >= FOLD * most) this.show(); else this.fold();
  }
  private fold() { if (this.empty && !this.hidden.size) return; this.empty = true; this.hidden = new Set(); this.version++; this.host.markDirty(); }
  private show() {
    if (!this.empty && this.hidden.has(this.stage.key)) return;
    if (this.host.renderer.sceneState(this.host.params) !== 'shown') return;
    this.empty = false; this.hidden = new Set([this.stage.key]); this.version++; this.host.markDirty();
  }
  private fetch(key: string) {
    if (this.fetching === key) return;
    const before = this.kept.get(key);
    if (before) { this.fetching = ''; this.next = before; this.prepare(); return; }
    this.fetching = key;
    const survey = this.survey;
    this.record({ galaxy: addressOf(key) }).then(answer => {
      if (this.stopped || this.fetching !== key || survey !== this.survey || this.now !== this.requested) return;
      this.fetching = '';
      if (!answer.ok) { this.trouble = reportRecord(answer.error); this.host.markDirty(); return; }
      this.next = this.fromRecord(answer.value);
      this.prepare();
    }).catch((e: unknown) => { if (this.stopped || survey !== this.survey || this.now !== this.requested || this.fetching !== key) return; this.fetching = ''; this.trouble = `${key} was not made: ${e instanceof Error ? e.message : e}`; });
  }
  private prepare() { if (this.host.renderer.canPrepare) this.host.renderer.prefetchScenario?.(this.next!.params); this.host.markDirty(); }
  private arrive() {
    const r = this.host.renderer, n = this.next!;
    if (r.canPrepare && r.sceneState(n.params) === 'none') { r.prefetchScenario?.(n.params); return; }
    const at = this.eye(), rows = this.rows(), { params, camera } = this.host, old = this.unitKpc(), speed = camera.flyVel ?? [0, 0, 0], from = this.stage.axes;
    this.next = null;
    if (JSON.stringify(params) !== JSON.stringify(this.stage.params)) this.edited();
    this.host.galaxy?.lay(n.params, addressOf(n.key));
    this.host.starSystem?.close();
    this.empty = r.sceneState(n.params) !== 'shown';
    this.hidden = new Set(this.empty ? [] : [n.key]);
    this.become(n.params, n.record ? n.key : undefined);
    this.stage = n; this.origin = n.key;
    this.epoch.companions(n.place);
    const k = old / this.unitKpc(), v = [0, 1, 2].map(i => k * (speed[0] * from[0][i]! + speed[1] * from[1][i]! + speed[2] * from[2][i]!));
    this.put(at, rows);
    camera.flyVel = n.axes.map(a => dot(a, v)) as Vec3;
    this.version++;
  }

  pick(x: number, y: number, c = this.host.shownCamera ?? this.host.camera): Found | null {
    if (!this.stage || !this.store) return null;
    const z = c.digitalZoom ?? 1, all = spots(this.view(c), this.drawn()), px = c.width / 2 + (x - c.width / 2) / z, py = c.height / 2 + (y - c.height / 2) / z;
    if (all.some(q => this.hidden.has(q.seen.key) && Math.hypot(q.x - px, q.y - py) < 2.5 * q.size)) return null;
    const s = pickSpot(all.filter(q => !this.hidden.has(q.seen.key)), px, py);
    return s && this.found(s);
  }
  private found(s: Spot): Found {
    return { where: { galaxy: addressOf(s.seen.key) }, key: s.seen.key, name: s.seen.name, kind: KINDS[s.seen.kind] ?? 'galaxy', distance: s.distance * this.now.a, z: s.seen.z, suns: s.seen.light[4]! * this.now.a ** 2 };
  }
  targets(most = 20, c = this.host.shownCamera ?? this.host.camera): (Found & { x: number; y: number; size: number; sceneAt: Vec3 })[] {
    if (!this.stage || !this.store) return [];
    const z = c.digitalZoom ?? 1, from = this.store.from;
    return spots(this.view(c), this.drawn()).sort((a, b) => b.size - a.size).slice(0, most).map(s => ({ ...this.found(s), sceneAt: this.scenePosition(moved(from, s.seen.at)), x: c.width / 2 + (s.x - c.width / 2) * z, y: c.height / 2 + (s.y - c.height / 2) * z, size: s.size * z }));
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
    const r = answer.value;
    const g = r.galaxy as Galaxy, from = this.eye(), c = this.host.camera, d = Math.hypot(...between(from, r.place)), size = Math.max(1.678 * g.discScale * (1 - g.bulge), g.bulgeRadius) / 1000 / this.now.a;
    const stop = Math.max(5 * size, size * cameraFocalPx(c) / (0.15 * c.height)), near = Math.max(0.005, Math.min(d, Math.hypot(...between(this.stage.place, from))));
    if (!(d > stop)) { const way = between(from, r.place); return this.stage.axes.map(a => dot(way, a)) as Vec3; }
    this.voyage = { from, to: r.place, near, stop, rows: this.rows(), u: share, seconds: Math.min(24, 4 + 1.6 * Math.log10(1 + (d / near) * (d / stop))), key: keyOf(r.address) };
    if (share === 1) this.sail(0);
    this.host.markDirty();
    return null;
  }
  private sail(dt: number) {
    const v = this.voyage!;
    v.u = Math.min(1, v.u + dt / v.seconds);
    const way = between(v.from, v.to), total = Math.hypot(...way), x = gone(smooth(v.u), total - v.stop, v.near, v.stop), ahead = unit(way);
    const t = smooth(v.u / 0.3), back = unit(v.rows[2].map((b, i) => b * (1 - t) - ahead[i]! * t) as Vec3);
    const d0 = v.rows[1], y = unit(d0.map((q, i) => q - dot(d0, back) * back[i]!) as Vec3), right: Vec3 = [y[1] * back[2] - y[2] * back[1], y[2] * back[0] - y[0] * back[2], y[0] * back[1] - y[1] * back[0]];
    this.put(moved(v.from, ahead.map(q => q * x)), t >= 1 || t > 0 ? [right, y, back] : v.rows);
    if (v.u >= 1) { this.voyage = null; }
  }
}

function bank([r, , b]: Axes) {
  const f = b.map(x => -x) as Vec3, h = Math.hypot(f[0], f[1]);
  if (h < 1e-4) return 0;
  const x = -f[1] / h, y = f[0] / h;
  return Math.atan2(r[0] * y * f[2] - r[1] * x * f[2] + r[2] * (x * f[1] - y * f[0]), r[0] * x + r[1] * y);
}
export function seenAt(s: Seen, a: number): Seen {
  if (a === 1) return s;
  const k = 1 / (a * a); return { ...s, z: Math.max(0, (1 + s.z) * a - 1), ballKpc: s.ballKpc / a, discKpc: s.discKpc / a, light: s.light.map(x => x * k), dustPower: s.dustPower * k, radio: s.radio * k, xray: s.xray * k };
}
export function guest(key: string, p: ProceduralGalaxyParams, r?: GalaxyRecord): Seen {
  const base = { key, row: -1, name: [0, 0] as [number, number], at: [0, 0, 0] as Vec3, fade: 1, satellite: false, z: 0 };
  if (r) {
    const g = r.galaxy as Galaxy, light = Float32Array.from(Object.values(g.seen)), old = g.byAge, ball = old[28]! * g.bulge / Math.max(1e-9, g.light.r), recent = (old[4]! + old[12]! + old[20]!) / Math.max(1e-9, g.light.r);
    return { ...base, name: [g.name.hi, g.name.lo], axis: r.axis, turn: r.turn, eta: r.eta, z: zOfEta(r.eta), kind: Math.max(0, KINDS.indexOf(g.kind)), light, ball: ballShare(ball, recent), ballKpc: g.bulgeRadius, discKpc: 1.678 * g.discScale,
      flat: Math.min(1, 1.2 * g.thickness), round: g.spheroidAxis, dustPower: r.dustPower, dustK: r.dustTemperature, radio: r.radio, xray: r.xray };
  }
  const b = stellarBudget(p), k = galaxyScale(p);
  return { ...base, axis: [0, 0, 1], turn: 0, kind: p.bulge > 0.7 ? 3 : p.bar > 0.3 ? 1 : 0, light: plainLight(p.intrinsicLum1e6LsunR * 1e6, b.recentLight), ball: ballShare(b.bulgeLight, b.recentLight),
    ballKpc: p.bulgeSize * k, discKpc: 1.678 * SCENE_RD * k, flat: 0.15, round: p.bulgeFlat, dustPower: 0, dustK: 20, radio: 0, xray: 0 };
}
