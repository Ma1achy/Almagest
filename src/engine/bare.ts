import { cameraViewKey, type CameraState, type FlightFrames } from '../core/camera';
import { spawn } from '../core/spawn';
import type { DebugOverlayConfig } from '../makers/galaxy/types';
import { TURN_ROOM, type BareAnswer, type BareMessage, type BareParts, type BareRequest, type ChangeMark, type Inquiry, type Opening } from './bare-choice';
import type { BodyScene } from './body/scene';
import { SystemRecords } from './body/system-records';
import { FlatScene } from './flat-scene';
import { BareQuestions } from './bare-questions';
import type { FlatHost } from './flat';
import type { FlatFrame, Hosts } from './hosts';
import { ownerBytes } from './owner-bytes';
import { spanLog } from './profile/span-log';
import { showFrame } from './world-frame';
import type { FrameReading } from './world-level';
import type { Moment } from '../universe/clock';
import type { GpuContext } from './gpu/context';
import type { FrameTelemetry } from './frame-telemetry';

export interface Visit {
  readonly bare?: boolean;
  camera: CameraState;
  debug: DebugOverlayConfig;
  address: string;
  clock: { now: Moment };
  obs?: { universeSeed?: number };
  flightFrames(): FlightFrames;
  changeMarks?(): readonly ChangeMark[];
}

export class BareRenderer {
  readonly scene = new FlatScene();
  readonly numbers = { framesPerSecond: 0, worstMs: 0, p99Ms: 0, late: 0, coming: 0, error: '', workerMs: 0, advanceMs: 0, prepareMs: 0, chooseMs: 0, receiveMs: 0, pageMs: 0, firstMs: null as number | null,
    answeredAtMs: 0, answerMs: 0,
    visited: 0, galaxies: 0, standsFor: 0, patches: 0, things: 0, requests: 0, replies: 0, movingFrames: 0, skipped: 0 };
  readonly startup = { deviceMs: 0, openMs: 0, recordMs: 0, firstWorkerMs: 0, firstReceiveMs: 0, firstDrawMs: 0, detailMs: 0 };
  private readonly telemetry: FrameTelemetry = {
    backend: 'webgpu', baseSplatCount: 0, activeSplatCount: 0, modelRebuilds: 0, cpuMs: 0, frameMs: 0, hasFloat32Blendable: false,
    hierarchy: { activeL0: 0, activeL1: 0, activeL2: 0, residentBlocks: 0, maxBlocks: 0,
      cacheHits: 0, cacheMisses: 0, spawnsThisFrame: 0, visibleBricks: 0, culledBricks: 0 },
    starfield: { baseStarCount: 0, dynamicPrimCount: 0, activeOctreeLevels: 0, cachedCells: 0, cellHits: 0, cellMisses: 0 },
  };
  private worker?: Worker;
  directed = false;
  directing = false;
  private sent = '';
  private time?: Moment;
  private begun = false;
  private bodies?: BodyScene | null;
  private edits = -1;
  private marks?: readonly ChangeMark[];
  private busy = false;
  private queued?: Visit;
  private lastEye = '';
  private measure = false;
  look = false;
  private readonly questions = new BareQuestions(() => this.gpu.onOpticsReady?.());
  memory?: Record<string, number>;
  onOpen?: (opening: Opening) => void;
  private failed = false;
  private wake?: 'now' | 'behind';
  private behind = false;
  protected closed = false;
  private receivedMs = 0;
  private askedMs = 0;
  private nowS = 0;
  private growsUntilS = 0;
  private pending = 0;
  private pendingBehind = 0;
  private readonly finished = () => {
    this.pending--;
    if (!this.closed && this.host.offscreen) this.onFree?.();
  };
  onFree?: () => void;
  private readonly intervals = new Float64Array(100);
  private previous = 0;
  private sample = 0;
  private rate(now: number) {
    if (this.previous) {
      this.intervals[this.sample++] = now - this.previous;
      if (this.sample === this.intervals.length) {
        this.intervals.sort();
        let total = 0;
        for (let i = 0; i < this.sample; i++) total += this.intervals[i]!;
        this.numbers.framesPerSecond = 1000 * this.sample / total;
        this.numbers.p99Ms = this.intervals[98]!;
        this.numbers.worstMs = this.intervals[99]!;
        this.sample = 0;
      }
    }
    this.previous = now;
  }
  private started = performance.now();
  private base: Float32Array = new Float32Array(0);
  private dynamic: Float32Array = new Float32Array(0);
  structure?: BareAnswer['structure'];
  starFrame?: string;
  answer?: BareAnswer;

  constructor(readonly host: FlatHost, protected readonly gpu: GpuContext, private readonly parts: BareParts,
    private readonly hosts: Pick<Hosts<FlatFrame>, 'prepare' | 'draw' | 'readings'>) {
    this.telemetry.hasTimestampQuery = !!host.time;
    if (gpu.population) gpu.population.onChange = () => gpu.onOpticsReady?.();
  }

  inquire(ask: Inquiry) { return this.questions.ask(ask); }

  measureMemory() {
    this.measure = true;
    this.gpu.onOpticsReady?.();
  }
  openedAt(start: number) {
    this.startup.deviceMs = this.started - start;
    this.started = start;
  }

  direct(make: () => Worker, failed: (reason: string) => void) {
    this.worker?.terminate();
    this.directed = true;
    return this.worker = spawn('Bare', make, failed);
  }

  start() {
    this.worker ??= this.begin();
    return this.worker;
  }
  private begin() {
    const worker = spawn('Bare', () => this.parts.worker(), why => {
      this.failed = true; this.busy = false; this.numbers.error = why;
      this.questions.close(why);
      this.gpu.onOpticsReady?.();
    });
    worker.onmessage = ({ data }: MessageEvent<BareMessage>) => this.receive(data);
    return worker;
  }

  get seenMs() { return this.nowS * 1000; }
  get ready() { return (this.directed || !!this.answer) && !this.failed; }
  get waiting() { return !this.failed && (this.busy && !this.behind || !!this.queued || this.pending > this.pendingBehind || !this.answer); }
  get saturated() { return this.directing || this.pending >= 2; }
  protected forgetStars() { this.base = this.dynamic = new Float32Array(0); this.structure = undefined; }
  private readonly records = new SystemRecords();
  protected more(_visit: Visit, frames: FlightFrames): Partial<BareRequest> | undefined { return { systemRecords: this.records.changes(frames.known) }; }
  protected news(more: Partial<BareRequest>) { return !!more.systemRecords; }
  protected sending(_request: BareRequest) { }
  protected takes(_data: BareAnswer) { return true; }
  protected shows(answer: BareAnswer, visit: Visit) { return visit.bare || answer.reading.eye.address === visit.address; }
  *heldStars(address?: string) {
    if (address !== undefined && address !== this.starFrame) return;
    yield this.base;
    yield this.dynamic;
  }

  private receive(data: BareMessage) {
    if (this.closed) return;
    const start = performance.now(), { startup, numbers } = this;
    let behind = false;
    if ('opened' in data) {
      startup.openMs = start - this.started - startup.deviceMs;
      startup.recordMs = data.opened.catalogueMs.record;
      this.onOpen?.(data.opened);
    } else if ('wake' in data) {
      if (data.news) this.parts.learn(data.news);
      if (this.wake !== 'now') this.wake = data.behind ? 'behind' : 'now';
      behind = !!data.behind;
    } else {
      behind = this.behind;
      this.busy = data.coarse;
      numbers.answeredAtMs = start;
      numbers.answerMs = start - this.askedMs;
      for (const span of data.spans ?? []) spanLog.note({ ...span, startMs: span.startMs - performance.timeOrigin });
      if (!data.coarse) numbers.replies++;
      if (!this.answer) startup.firstWorkerMs = data.workerMs;
      numbers.workerMs = data.workerMs;
      numbers.error = data.error;
      if (this.takes(data)) this.accept(data, start);
      if (!this.busy && this.queued) {
        const next = this.queued;
        this.queued = undefined;
        this.ask(next, next.flightFrames(), start);
      }
    }
    this.receivedMs += performance.now() - start;
    this.gpu.onOpticsReady?.(behind);
  }

  private accept(data: BareAnswer, start: number) {
    this.answer = data;
    if (data.told !== undefined) this.questions.answer(data.told);
    const { scene, numbers, telemetry } = this;
    scene.apply(data);
    if (data.web) {
      this.host.webMarks.update(data.web, scene.marks.stride);
      this.growsUntilS = data.web.growsUntilS ?? this.growsUntilS;
    }
    if (data.structure) { this.structure = data.structure; this.starFrame = data.reading.eye.address; telemetry.modelRebuilds++; }
    if (data.base) this.base = data.base;
    if (data.dynamic) this.dynamic = data.dynamic;
    if (data.memory) this.memory = { ...data.memory, ...ownerBytes({
      pageRows: scene, view: this.host.view, heldStars: [this.base, this.dynamic, this.structure], reply: data,
      pageBodies: this.bodies, population: this.gpu.population, timing: this.intervals, ...this.parts.buffers?.(),
    }) };
    if (data.stars) telemetry.starfield = data.stars;
    telemetry.baseSplatCount = data.stars?.baseStarCount ?? 0;
    telemetry.activeSplatCount = this.host.webMarks.count + scene.marks.count;
    numbers.visited = data.visited; numbers.galaxies = data.galaxies; numbers.standsFor = data.standsFor ?? data.galaxies;
    numbers.patches = data.patches; numbers.things = data.things;
    if (numbers.firstMs === null) this.startup.firstReceiveMs += performance.now() - start;
  }

  private ask(visit: Visit, frames: FlightFrames, atMs: number, eye = cameraViewKey(visit.camera), behind = false) {
    if (this.failed) return;
    if (this.busy) {
      if (behind) return;
      if (this.queued && eye !== this.lastEye) this.numbers.skipped++;
      this.queued = visit;
      return;
    }
    const { camera, debug, address, clock: { now: time } } = visit;
    const { bodies, population: things } = this.gpu, edits = things?.edits ?? 0, more = this.more(visit, frames);
    if (!more) { this.queued = visit; this.gpu.onOpticsReady?.(); return; }
    const marks = visit.changeMarks?.(), newMarks = marks !== this.marks && !!(marks?.length || this.marks?.length);
    const key = [address, eye, debug.showOctree, debug.fillCells, debug.octreeChannel, debug.showAxesAndDustBox, debug.items, debug.system, debug.fields && JSON.stringify(debug.fields)].join('/');
    const look = this.look || !!this.questions.next;
    if (!this.measure && !look && !this.wake && key === this.sent && !this.news(more) && bodies === this.bodies &&
        edits === this.edits && time === this.time && !newMarks) return;
    this.behind = behind && this.wake !== 'now' && key === this.sent;
    const request: BareRequest = { address, time, nowS: this.nowS, viewChanged: key !== this.sent,
      camera, room: TURN_ROOM, frames: { scene: frames.scene, known: frames.known }, debug, ...more };
    if (debug.fields) request.seed = visit.obs?.universeSeed;
    if (this.measure) request.measure = true;
    if (this.wake) request.wake = true;
    if (look) request.look = true;
    if (this.questions.next) request.inquire = this.questions.next;
    if (!this.begun) request.font = this.parts.font;
    if (this.bodies !== bodies) request.bodies = bodies;
    if (newMarks) request.changeMarks = marks ? [...marks] : [];
    if (things && this.edits !== edits) request.items = { override: things.override,
      entries: Array.from(things.index.all(), ({ cell, kind, item }) => ({ cell, kind: kind.id, item })) };
    this.sending(request);
    this.askedMs = atMs;
    this.start().postMessage(request);
    this.numbers.requests++;
    this.sent = key; this.begun = true; this.bodies = bodies; this.edits = edits; this.time = time; this.marks = marks;
    this.busy = true;
    this.wake = undefined;
    this.measure = this.look = false;
    this.queued = undefined;
  }

  render(visit: Visit, force: boolean, began: number, behind = false) {
    const { camera } = visit, frames = visit.flightFrames();
    const start = performance.now(), { numbers, telemetry } = this;
    numbers.prepareMs = start - began;
    this.nowS = began / 1000;
    this.host.view.allFar = !!visit.debug.allFar;
    if (this.host.view.nowS < this.growsUntilS) {
      this.host.view.nowS = this.nowS;
      this.gpu.onOpticsReady?.(true);
    }
    const eye = cameraViewKey(camera);
    if (this.lastEye && eye !== this.lastEye) numbers.movingFrames++;
    this.ask(visit, frames, start, eye, behind);
    this.lastEye = eye;
    numbers.receiveMs = this.receivedMs;
    this.receivedMs = 0;
    numbers.chooseMs = performance.now() - start;
    const { answer } = this, shown = !!answer && this.shows(answer, visit);
    numbers.coming = answer?.coming ?? 0;
    numbers.late = Number(this.busy && !this.behind || !!this.queued || !shown) + (answer?.late ?? 0);
    telemetry.stands = shown;
    telemetry.held = !shown;
    telemetry.waiting = telemetry.unfinished = !!numbers.late;
    if (answer) {
      const view = shown ? { camera, frames } : answer.reading.eye;
      const done = this.draw(this.scene, view.camera, view.frames, force || !!this.onFree || !shown, start, answer.reading, shown && !numbers.late, behind);
      if (done && !answer.coarse) this.startup.detailMs ||= performance.now() - this.started;
    }
    if (this.memory) for (const host of this.hosts.readings) this.memory[host.name] = host.bytes;
    telemetry.cpuMs = telemetry.frameMs = numbers.pageMs = performance.now() - start + numbers.receiveMs + numbers.prepareMs + numbers.advanceMs;
    return telemetry;
  }

  draw(scene: FlatScene, camera: CameraState, frames: FlightFrames, force: boolean, start: number, reading?: FrameReading, whole = !this.numbers.late, behind = false) {
    if (!showFrame(this.hosts, { scene, camera, frames, force }, reading)) return;
    this.rate(start);
    if (this.numbers.firstMs === null) {
      this.numbers.firstMs = performance.now() - this.started;
      if (reading) this.startup.firstDrawMs = reading.ms.place + reading.ms.draw;
    }
    const done = this.gpu.lease!.device.queue.onSubmittedWorkDone();
    this.pending++;
    if (behind) this.pendingBehind++;
    const finished = () => { if (behind) this.pendingBehind--; this.finished(); };
    void done.then(finished, finished);
    this.gpu.submitted(done, true, whole);
    return done;
  }

  destroy() {
    this.closed = true;
    this.questions.close('Picture closed');
    this.worker?.terminate();
    if (this.gpu.population) this.gpu.population.onChange = undefined;
  }
}
