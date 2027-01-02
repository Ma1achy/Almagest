import { mark } from '../core/tape/start';
import { rememberStar } from '../search/distance/notes';
import { shareDraws } from '../search/distance/galaxy';
import { plannedStepS, type TravelPlan } from '../engine/run/level/forecast';
import type { WorkState } from '../engine/run/memory/port';
import { type Recovery } from '../engine/render/gpu/recovery/restore';
import { profileMs } from '../core/tape/profile';
import { Reframed, samePlacement } from '../core/physics/frames/reframe';
import type { FlightFrames } from '../core/physics/frames/flight';
import { GalaxyRide } from '../engine/render/camera/flight/follow';
import { bareCamera } from './flight/galaxy-eye';
import { cameraIn } from '../engine/render/camera/flight/view-axes';
import { enterOrbitFromFly } from '../engine/render/camera/flight/state';
import type { BareRenderer } from '../engine/render/frame/render.gpu';
import { FrameWorker } from '../engine/run/jobs/frame';
import type { BareParts, ChangeMark, GalaxyAxes } from '../engine/render/frame/choice';
import { fieldWire, type FieldDebug } from './field/wire';
import { DEBUG } from '../engine/run/config/debug-overlay';
import type { ViewHost } from '../engine/render/views/view-choice.dev';
import { GpuContext } from '../engine/render/gpu/context.gpu';
import { PictureHosts } from '../engine/render/frame/picture-hosts';
import type { ChangeShelf } from '../names/change/shelf';
import type { UniverseChanges } from '../names/change/updates';
import { UniverseClock } from '../universe/time/clock';
import { USUAL_SIGHT, writtenSight, type Sight } from '../universe/time/sight';
import type { FlightStance, Unreached } from './flight/eye';
import { hasWorkers } from '../engine/run/jobs/supply';
import type { ExpectedPlace, ExpectedPlaces, Expecting } from './expected';
import { untilLoaded } from './until-loaded';
import type { LandingWish } from './things/landing';
import { attempt, failed, succeeded, type Result } from '../core/result';
import type { RecordFault } from '../universe/interface';
import { timeLimitWords } from '../universe/time/limit-words';
import { heard } from '../core/workers/spawn';
import type { BareChanges } from './saving/kept-changes';
import { commonIn, NONE, type Settings } from '../universe/common';
import { seedOf } from '../core/random/universe';
import type { visitFaces } from './plug/visit-faces';
import type { BareLook } from './views/index.dev';
import { freshViewing } from './views/words';
import type { GalaxyWish } from './galaxy/search';
import type { BareTravel } from './flight/travel';
import type { Awaited } from '../engine/render/frame/hosts';
import type { Destination } from './workers/address';
import type { NebulaAsk } from './inquiry/nebula';
import type { GroundView } from '../kinds/land/planet/land/ground/ask';
import type { Answer, PlaceAsked } from '../universe/address/faces';
import type { NebulaPlace } from '../makers/cosmos/galaxy/physics/nebular/gives';
import type { WorldView } from './inquiry/world-view.dev';

const NO_MARKS: ChangeMark[] = [];

function keepStar(star: NonNullable<LandingWish['star']>) {
  rememberStar(star);
  heard(import('../engine/run/jobs').then(({ work }) => { rememberStar(star, work()); }), 'The crew could not keep the star');
}

export class BareSession {
  readonly clock: UniverseClock;
  readonly camera = bareCamera();
  readonly worldView: WorldView = { showCauses: false, redraw: () => this.markDirty() };
  causeChain() { return this.travel?.causeChain(this.worldView.depthBar); }
  readonly debug: FieldDebug = { ...DEBUG };
  private readonly fieldWire = fieldWire(this.debug);
  readonly obs: ViewHost['obs'] & { universeSeed?: number } & Settings = { shaderDebugMode: 0 };
  readonly gpu: GpuContext;
  readonly hosts: PictureHosts;
  private readonly axes = new Map<string, GalaxyAxes>();
  private eye?: FlightFrames;
  private readonly galaxyRide = new GalaxyRide();
  private addressWorker?: Worker;
  private endDraws?: () => void;
  private workerOpened = false;
  private workerSight = '';
  private readonly opens: (() => void)[] = [];
  private dirty = true;
  private later = false;
  uncapped = false;
  private detached?: ReturnType<BareRenderer['detach']>;
  private plan?: TravelPlan<BareSession['camera']>;
  get forecast() { return this.plan; }
  anticipate(plan?: TravelPlan<BareSession['camera']>) {
    this.plan = plan;
    this.markDirty();
  }
  private expectations?: ExpectedPlaces;
  private expecting(ask: (places: ExpectedPlaces, of: typeof import('./expected')) => void) {
    if (!hasWorkers()) return;
    heard(untilLoaded('The places expected', () => import('./expected')).then(of => {
      ask(this.expectations ??= new of.ExpectedPlaces(this), of);
    }), 'The places expected could not be asked for');
  }
  expect(from: Expecting, places: readonly ExpectedPlace[]) { this.expecting(expected => { expected.expect(from, places); }); }
  expectTyped(text: string) { this.expecting((expected, { placesIn }) => { expected.expect('typed', placesIn(text)); }); }
  private landingsAhead: readonly LandingWish[] = [];
  awaited: readonly Awaited[] = [];
  expectLandings(expected: readonly LandingWish[]) {
    this.landingsAhead = expected;
    this.awaited = expected.flatMap(({ land }) => land?.planet ? [{ planet: land.planet }] : []);
    this.markDirty();
    if (!this.workerOpened || !this.addressWorker) return;
    for (const { star } of expected) if (star) keepStar(star);
    this.addressWorker.postMessage({ expected });
  }
  // source: a jump to the Moon on the chip (2 January 2027), the record of its land was asked for .7 s after the goal was known, when its system stood
  landAhead(asked: PlaceAsked, star?: LandingWish['star']) {
    if (!this.addressWorker || !this.workerOpened) return;
    if (star) keepStar(star);
    this.addressWorker.postMessage({ landAhead: { asked, star } });
  }
  openLanding(address: string, view: GroundView): 'asked' | 'land comes' | undefined {
    const worker = this.addressWorker, landing = worker && this.workerOpened && this.travel?.landingWish(address);
    if (!landing) return;
    if (landing.star) keepStar(landing.star);
    const sent = attempt(() => worker.postMessage({ landing: { ...landing, view } }), why => ({ kind: 'preparation' as const, why }));
    if (sent.ok) return landing.land ? 'asked' : 'land comes';
    this.notice('Could not prepare the landing. ' + String(sent.error.why));
  }
  flightStepS(stepS: number, halfDistanceS: number) {
    return plannedStepS(stepS, halfDistanceS, this.flat?.workMs);
  }
  private state?: WorkState;
  get workState() { return this.state; }
  control(state: WorkState) {
    if (state !== 'pressure') this.state = state;
    (this.flat ?? this.detached)?.control(state);
  }
  held = false;
  drawingHeldView = false;
  onWake?: () => void;
  get start() { return this.destination.start ?? 'spiral'; }
  get params() { return this.axes.get(this.address)!.params; }
  get galaxyRecord() { return this.axes.get(this.address)?.params; }
  get address() { return this.eye?.scene.kind === 'universe' ? '' : this.eye?.scene.id ?? ''; }
  get findingStart() { return this.eye?.scene.kind === 'universe' && !this.startRefused; }
  private startRefused?: string;
  get startFault() { return this.startRefused; }
  get sceneUnitPc() { return this.eye!.scene.unitPc; }
  get structure() { return this.flat?.starFrame === this.address ? this.flat.structure : undefined; }
  travel?: BareTravel;
  look?: BareLook;
  readonly viewing = freshViewing();
  flightStance: FlightStance = {};
  unreached?: Unreached;
  readStance?: () => FlightStance;
  applyStance?: (stance: FlightStance) => void;
  private currentSight: Sight;
  get sight(): Sight { return this.currentSight; }
  private sendSight(): void {
    const worker = this.addressWorker;
    if (!worker || !this.workerOpened) return;
    const next = writtenSight(this.currentSight);
    if (next === this.workerSight) return;
    const sent = attempt(() => worker.postMessage({ timeSight: this.currentSight }), why => ({ kind: 'sight' as const, why }));
    if (sent.ok) this.workerSight = next;
    else this.notice('Could not update way of seeing time. ' + String(sent.error.why));
  }
  setSight(sight: Sight): void {
    if (writtenSight(this.currentSight) === writtenSight(sight)) return;
    this.currentSight = sight;
    this.sendSight();
    this.markDirty();
  }
  syncSight(): void {
    const saved = this.kept?.sight();
    if (saved?.ok) this.setSight(saved.value);
  }
  flightFrames() { return this.travel?.flightFrames() ?? this.eye!; }

  orbitIn({ frame, params }: GalaxyAxes, fromHere = true) {
    if (fromHere) {
      Object.assign(this.camera, cameraIn(this.camera, this.flightFrames(), frame));
      enterOrbitFromFly(this.camera);
    } else Object.assign(this.camera, bareCamera(this.camera.width, this.camera.height), { place: undefined });
    this.remember({ frame, params });
    if (this.kept && this.kept.store.version > 0) this.syncSight();
    this.travel?.inScene(this.eye!);
    this.markDirty();
  }

  private remember(axes: GalaxyAxes) {
    this.axes.set(axes.frame.id, axes);
    const known = [...this.axes.values()].map(a => a.frame).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    this.eye = { scene: axes.frame, known };
  }

  private followGalaxy(axes: GalaxyAxes) {
    const { frame } = axes;
    if (samePlacement(this.eye!.scene, frame)) {
      this.axes.set(frame.id, axes);
      return;
    }
    const moved = new Reframed(frame);
    Object.assign(this.camera, this.galaxyRide.move(this.camera, this.flightFrames(), moved));
    this.remember(axes);
    this.travel?.followGalaxy(moved);
  }

  async axesAt(address: string): Promise<Result<GalaxyAxes, { kind: 'galaxy visit'; message: string }>> {
    if (address === this.address) return succeeded(this.axes.get(address)!);
    const { flat } = this;
    if (!flat) return failed({ kind: 'galaxy visit', message: 'Waiting for the picture' });
    const reply = await flat.inquire({ of: 'galaxy-address', address });
    if (!reply.ok) return failed({ kind: 'galaxy visit', message: reply.error.say });
    const found = reply.value as Result<GalaxyAxes, RecordFault | { kind: 'not a galaxy of the catalogue' }> | null;
    if (!found) {
      const fault = flat.answer?.timeFault;
      return failed({ kind: 'galaxy visit', message: fault ? timeLimitWords(fault) : 'The galaxy could not be opened' });
    }
    if (!found.ok) return failed({ kind: 'galaxy visit', message: 'message' in found.error ? found.error.message : 'Choose a galaxy in the catalogue' });
    return succeeded(found.value);
  }

  readonly nebulaAt = async (asked: NebulaAsk): Promise<Answer<NebulaPlace>> => {
    const reply = await this.flat?.inquire({ of: 'nebula', ...asked });
    if (!reply?.ok || !reply.value) return failed({ kind: 'part-not-in-yet', what: reply && !reply.ok ? reply.error.say : 'the picture of ' + asked.galaxy });
    return reply.value as Answer<NebulaPlace>;
  };

  async axesNear({ start, fromMpc }: GalaxyWish, wanted: () => boolean): Promise<Result<GalaxyAxes, { kind: 'galaxy visit'; message: string }> | undefined> {
    const { flat } = this;
    if (!flat || !wanted()) return;
    const reply = await flat.inquire({ of: 'galaxy-near', start, fromMpc });
    if (!wanted()) return;
    if (!reply.ok) return failed({ kind: 'galaxy visit', message: reply.error.say });
    const found = reply.value as Result<GalaxyAxes, { kind: string; message: string }> | null;
    if (found) return found.ok ? found : failed({ kind: 'galaxy visit', message: found.error.message });
    const fault = flat.answer?.timeFault;
    return failed({ kind: 'galaxy visit', message: fault ? timeLimitWords(fault) : 'The galaxy could not be opened' });
  }

  useAxes(axes: GalaxyAxes) {
    Object.assign(this.camera, cameraIn(this.camera, this.flightFrames(), axes.frame));
    this.remember(axes);
    if (this.kept && this.kept.store.version > 0) this.syncSight();
    this.travel?.inScene(this.eye!);
    this.markDirty();
  }

  async openAddress(address: string) {
    if (address === this.address) return succeeded(undefined);
    const found = await this.axesAt(address);
    if (!found.ok) return found;
    this.leave();
    this.orbitIn(found.value, false);
    return succeeded(undefined);
  }

  async survey() {
    const { BareTravel } = await import('./flight/travel');
    const travel = new BareTravel(this, this.destination.seed, this.eye);
    Object.assign(travel.obs, this.destination.how);
    return travel;
  }

  async whenOpened() { if (!this.axes.size && !this.startRefused) await new Promise<void>(done => { this.opens.push(done); }); }

  async visit(found?: BareTravel, designed = false) {
    await this.keeping();
    if (!designed || !this.eye) await this.whenOpened();
    if (!this.travel) {
      const travel = found ?? await this.survey();
      this.travel ??= travel;
    }
    return this.travel;
  }

  leave() {
    this.travel?.leave();
    this.travel = undefined;
    this.markDirty();
  }

  saveOf: () => number = () => 0;
  saveName?: () => string | undefined;
  kept?: BareChanges;
  private knownAsked = false;
  private asked?: Promise<BareChanges>;
  onStores?: (shelf: ChangeShelf) => void;
  keeping(): Promise<BareChanges> {
    return this.asked ??= import('./saving/kept-changes').then(({ BareChanges }) => {
      this.kept = new BareChanges(this, this.destination.seed);
      this.onStores?.(this.kept.shelf);
      if (this.kept.store.version > 0) this.syncSight();
      this.markDirty();
      return this.kept;
    });
  }
  get changes(): UniverseChanges { return this.kept!.store; }
  private faceSet?: Promise<ReturnType<typeof visitFaces>>;
  async faces() {
    const opening = this.faceSet ??= Promise.all([import('./plug/visit-faces'), import('./galaxy/arms').then(({ armsSoon }) => armsSoon())]).then(([module]) => module.visitFaces());
    const kept = await this.keeping(), store = kept.store;
    await kept.shelf.read(store);
    const obs = this.travel?.obs ?? this.obs;
    return (await opening)({ seed: seedOf(obs), how: commonIn(obs) }, store);
  }
  changeMarks(): ChangeMark[] { return this.kept?.marks() ?? NO_MARKS; }
  changesMoved(): void { this.syncSight(); this.travel?.stars.refresh(); this.markDirty(); }

  private readonly parts: BareParts;
  openPlace() { if (!this.flat) this.detached ??= new FrameWorker(this.parts); }

  get flat(): BareRenderer | undefined { return this.hosts.flat; }
  get ready() { return this.gpu.phase === 'ready' && !this.gpu.paused; }

  constructor(canvas: HTMLCanvasElement, private readonly destination: Destination, readonly notice: (why: string) => void, recovery: Recovery) {
    const start = profileMs();
    this.clock = new UniverseClock(destination.time);
    this.currentSight = destination.mode === 'light-stopped' && destination.stoppedAt
      ? { mode: 'light-stopped', stoppedAt: destination.stoppedAt }
      : destination.mode === 'light-running'
        ? { mode: 'light-running' }
        : USUAL_SIGHT;
    this.obs.universeSeed = destination.seed;
    Object.assign(this.obs, destination.how);
    this.parts = {
      skyWriter: async device => (await import('../kinds/land/weather/sky/lay.gpu')).skyWriter(device),
      pictures: async () => {
        const [{ cards, take }, { picturesOf }] = await Promise.all([this.faces(), import('./plug/pictures')]);
        return picturesOf(cards, { seed: destination.seed, how: destination.how }, take);
      },
      worker: () => {
        const worker = new Worker(new URL('./workers/address.worker.ts', import.meta.url), { type: 'module' });
        this.addressWorker = worker;
        mark('frame worker asked');
        this.endDraws?.();
        const sight = this.currentSight;
        this.workerSight = writtenSight(sight);
        worker.postMessage({
          ...destination,
          at: this.address || destination.at,
          time: this.clock.now,
          mode: sight.mode,
          ...(sight.mode === 'light-stopped' ? { stoppedAt: sight.stoppedAt } : { stoppedAt: undefined }),
        });
        return worker;
      },
      learn: news => { this.travel?.learn(news); },
      buffers: () => this.travel?.buffers() ?? {},
    };
    this.hosts = new PictureHosts(this.parts);
    this.gpu = new GpuContext(async lease => {
      const opened = await this.hosts.open(lease, this.gpu, canvas);
      if (!opened.ok) {
        if (lease.active) this.gpu.fail(opened.error.cause ?? Error(opened.error.message));
        return;
      }
      if (lease.active && this.flat) {
        this.flat.openedAt(start);
        this.flat.onOpenFault = why => {
          this.startRefused = why;
          for (const done of this.opens.splice(0)) done();
          this.markDirty();
        };
        this.flat.onWebOpen = data => {
          this.eye = data.frames;
          const { cellSize } = data.frames.scene, { cell, offset } = data.centre;
          this.camera.panGal = [0, 1, 2].map(axis => cell[axis]! * cellSize + offset[axis]!) as [number, number, number];
          this.camera.place = undefined;
          this.workerOpened = true;
          if (this.landingsAhead.length) this.expectLandings(this.landingsAhead);
          this.sendSight();
          this.markDirty();
        };
        this.flat.onOpen = data => {
          const axes = { frame: data.frames.scene, params: data.params };
          if (this.findingStart && this.travel?.stars.focus.design) this.axes.set(axes.frame.id, axes);
          else if (this.findingStart) {
            if (this.camera.mode === 'fly') this.orbitIn(axes);
            else {
              this.camera.panGal = [0, 0, 0];
              this.camera.place = undefined;
              this.remember(axes);
            }
          } else if (!this.eye) this.remember(axes);
          const worker = this.addressWorker;
          if (worker) {
            const endShare = shareDraws(worker, destination.seed, destination.how ?? NONE);
            let over = false, endTold: (() => void) | undefined;
            if (hasWorkers()) heard(import('../engine/run/jobs').then(({ work }) => {
              if (!over) endTold = work().tellExpected(onlyExpected => { worker.postMessage({ onlyExpected }); });
            }), 'The frame worker is not told which place is expected');
            this.endDraws = () => { over = true; endShare(); endTold?.(); };
          }
          this.workerOpened = true;
          if (this.landingsAhead.length) this.expectLandings(this.landingsAhead);
          if (this.kept && this.kept.store.version > 0) this.syncSight();
          this.sendSight();
          for (const done of this.opens.splice(0)) done();
        };
        this.flat.onGalaxyTime = (address, time) => {
          if (time.ok && address === this.address) this.followGalaxy(time.value);
        };
        if (this.detached) {
          this.flat.resume(this.detached);
          this.detached = undefined;
          this.markDirty();
        } else this.flat.start();
      }
    }, () => {
      if (this.gpu.phase === 'closed') {
        this.endDraws?.();
        this.detached?.close();
        this.detached = undefined;
      } else if (this.workerOpened && this.flat) this.detached = this.flat.detach();
      this.workerOpened = !!this.detached;
      this.hosts.destroy();
    }, notice, notice, recovery);
    this.gpu.onOpticsReady = behind => {
      if (!behind) { this.markDirty(); return; }
      this.later = true;
      this.onWake?.();
    };
  }

  markDirty() { this.dirty = true; this.onWake?.(); }

  get changed() { return (!this.held || this.drawingHeldView) && this.dirty; }

  wantsFrame() {
    return this.held ? this.drawingHeldView && (this.dirty || this.later) :
      this.dirty || this.later || this.uncapped && !!this.flat?.ready;
  }

  private get owed(): boolean { return !!this.travel?.stars.piecesOwed; }

  frame(width: number, height: number) {
    const began = profileMs(), { flat, camera } = this;
    if (width !== camera.width || height !== camera.height) {
      camera.width = width;
      camera.height = height;
      this.dirty = true;
    }
    if (!this.ready || !this.wantsFrame()) {
      flat?.restFrameRate();
      return;
    }
    if (!this.workerOpened || !flat || flat.saturated) return;
    if (!this.held || this.owed) this.travel?.syncClock();
    const behind = !this.dirty && this.later;
    this.dirty = this.later = false;
    if (this.debug.fields || this.fieldWire.active) this.fieldWire.prepare(flat, this.kept?.store, commonIn(this.obs));
    const drawn = flat.render(this, this.uncapped, began, behind);
    this.fieldWire.sent();
    if (this.owed) this.markDirty();
    if (!this.knownAsked && flat.numbers.firstMs !== null) {
      this.knownAsked = true;
      this.expecting(expected => { heard(expected.expectKnown(), 'The known worlds could not be expected'); });
    }
    if (!this.asked && flat.numbers.firstMs !== null) heard(this.keeping(), 'Changes could not be read');
    return drawn;
  }
}
