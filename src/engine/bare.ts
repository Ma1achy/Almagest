import { cameraViewKey, type CameraState, type FlightFrames } from '../core/camera';
import { spawn } from '../core/spawn';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../makers/galaxy/types';
import { TURN_ROOM, type BareAnswer, type BareMessage, type BareParts, type BareRequest, type Opening } from './bare-choice';
import type { BodyScene } from './body/scene';
import { FlatTransfer } from './flat-transfer';
import { FlatScene } from './flat-scene';
import type { FlatHost } from './flat';
import type { FlatFrame, Hosts } from './hosts';
import { ownerBytes } from './owner-bytes';
import { showFrame } from './world-frame';
import type { FrameReading } from './world-level';
import type { Moment } from '../universe/clock';
import type { GpuContext } from './gpu/context';
import type { FrameTelemetry } from './renderer';

const empty = new Float64Array(0);
/** So long the scene being left waits for the galaxies round the next one, ms; then that one comes without them. */
const NEIGHBOURS_MS = 250;

/** What a picture is taken of. */
export interface Visit {
  params: ProceduralGalaxyParams;
  paramsEpoch: number;
  camera: CameraState;
  debug: DebugOverlayConfig;
  address: string;
  clock: { now: Moment };
  obs?: { universeSeed?: number };
  flightFrames(): FlightFrames;
}

export class BareRenderer {
  readonly scene = new FlatScene();
  readonly numbers = { framesPerSecond: 0, worstMs: 0, p99Ms: 0, late: 0, error: '', workerMs: 0, advanceMs: 0, prepareMs: 0, chooseMs: 0, receiveMs: 0, pageMs: 0, firstMs: null as number | null,
    visited: 0, galaxies: 0, standsFor: 0, patches: 0, things: 0, requests: 0, replies: 0, movingFrames: 0, skipped: 0 };
  readonly startup = { deviceMs: 0, openMs: 0, recordMs: 0, aroundMs: 0, firstWorkerMs: 0, firstReceiveMs: 0, firstDrawMs: 0, detailMs: 0 };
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
  private address = '';
  private time?: Moment;
  private epoch?: number;
  private bodies?: BodyScene | null;
  private readonly catalogue = new FlatTransfer(this.scene.marks, edit => {
    if (this.closed) return;
    this.start().postMessage(edit, [edit.positions.buffer]);
  });
  private edits = -1;
  private busy = false;
  private queued?: Visit;
  private lastEye = '';
  private leftMs = 0;
  private measure = false;
  /** The next request asks how its frame was made. */ look = false;
  /** Bytes by who holds them, once they were asked for. */ memory?: Record<string, number>;
  onOpen?: (opening: Opening) => void;
  private failed = false;
  private wake = false;
  private closed = false;
  private receivedMs = 0;
  private pending = 0;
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
  answer?: BareAnswer;

  constructor(readonly host: FlatHost, private readonly gpu: GpuContext, private readonly parts: BareParts,
    private readonly hosts: Pick<Hosts<FlatFrame>, 'prepare' | 'draw' | 'readings'>) {
    this.telemetry.hasTimestampQuery = !!host.time;
    if (gpu.population) gpu.population.onChange = () => gpu.onOpticsReady?.();
  }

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
      this.gpu.onOpticsReady?.();
    });
    worker.onmessage = ({ data }: MessageEvent<BareMessage>) => this.receive(data);
    return worker;
  }

  get ready() { return (this.directed || !!this.answer) && !this.failed; }
  /** An answer is on its way, or a picture is at the chip. */
  get waiting() { return !this.failed && (this.busy || !!this.queued || this.pending > 0 || !this.answer); }
  get saturated() { return this.directing || this.pending >= 2; }
  *heldStars() { yield this.base; yield this.dynamic; }

  private receive(data: BareMessage) {
    if (this.closed) return;
    const start = performance.now(), { startup, numbers } = this;
    if ('opened' in data) {
      startup.openMs = start - this.started - startup.deviceMs;
      startup.recordMs = data.opened.catalogueMs.record;
      this.onOpen?.(data.opened);
    } else if ('wake' in data) {
      if (data.news) this.parts.learn(data.news);
      this.wake = true;
    } else {
      this.busy = data.coarse;
      if (!data.coarse) numbers.replies++;
      if (!this.answer) startup.firstWorkerMs = data.workerMs;
      if (data.aroundMs) startup.aroundMs = data.aroundMs;
      numbers.workerMs = data.workerMs;
      numbers.error = data.error;
      // A next scene with nothing in it yet does not take the place of the one on show.
      const { answer } = this, other = answer && (answer.epoch !== data.epoch || answer.reading.eye.address !== data.reading.eye.address);
      if (!other || data.reading.bytes) this.accept(data, start);
      if (!this.busy && this.queued) {
        const next = this.queued;
        this.queued = undefined;
        this.ask(next, next.flightFrames());
      }
    }
    this.receivedMs += performance.now() - start;
    this.gpu.onOpticsReady?.();
  }

  private accept(data: BareAnswer, start: number) {
    if (this.answer?.epoch !== data.epoch) {
      this.base = this.dynamic = new Float32Array(0);
      this.structure = undefined;
    }
    this.answer = data;
    const { scene, numbers, telemetry } = this;
    scene.apply(data);
    if (data.web) this.host.catalogue.update(data.web, scene.marks.stride);
    if (data.structure) { this.structure = data.structure; telemetry.modelRebuilds++; }
    if (data.base) this.base = data.base;
    if (data.dynamic) this.dynamic = data.dynamic;
    if (data.memory) this.memory = { ...data.memory, ...ownerBytes({
      pageRows: scene, view: this.host.view, heldStars: [this.base, this.dynamic, this.structure], reply: data,
      pageBodies: this.bodies, population: this.gpu.population, timing: this.intervals, ...this.parts.buffers?.(),
    }) };
    if (data.stars) telemetry.starfield = data.stars;
    telemetry.baseSplatCount = data.stars?.baseStarCount ?? 0;
    telemetry.activeSplatCount = this.host.catalogue.count + scene.marks.count;
    numbers.visited = data.visited; numbers.galaxies = data.galaxies; numbers.standsFor = data.standsFor ?? data.galaxies;
    numbers.patches = data.patches; numbers.things = data.things;
    if (numbers.firstMs === null) this.startup.firstReceiveMs += performance.now() - start;
  }

  /** Asks for this eye's rows, or keeps it until the answer under way has come: only the last eye is worth asking for. */
  private ask(visit: Visit, frames: FlightFrames, eye = cameraViewKey(visit.camera)) {
    if (this.failed) return;
    if (this.busy) {
      if (this.queued && eye !== this.lastEye) this.numbers.skipped++;
      this.queued = visit;
      return;
    }
    const { params, paramsEpoch: epoch, camera, debug, address, clock: { now: time } } = visit;
    const { bodies, population: things, universe } = this.gpu, edits = things?.edits ?? 0;
    const next = this.epoch !== epoch || this.address !== address;
    let catalogue = this.catalogue.choose(debug.hideGalaxies ? undefined : universe?.flatRows?.());
    if (next && this.answer && !catalogue && this.catalogue.turning) {
      // The galaxies round the next scene are on their way, in its own axes. Those of the last one would stand in the wrong places.
      this.leftMs ||= performance.now();
      if (performance.now() - this.leftMs < NEIGHBOURS_MS) { this.queued = visit; this.gpu.onOpticsReady?.(); return; }
      catalogue = 'clear';
    }
    const key = [address, eye, debug.showOctree, debug.fillCells, debug.octreeChannel, debug.showAxesAndDustBox, universe?.empty, debug.fields && JSON.stringify(debug.fields)].join('/');
    if (!this.measure && !this.look && !this.wake && key === this.sent && epoch === this.epoch && bodies === this.bodies &&
        !catalogue && edits === this.edits && time === this.time) return;
    this.leftMs = 0;
    const request: BareRequest = { address, time, epoch, viewChanged: key !== this.sent || this.epoch !== epoch,
      camera, room: TURN_ROOM, frames: { scene: frames.scene, known: frames.known }, debug, empty: !!universe?.empty };
    if (debug.fields) request.seed = visit.obs?.universeSeed;
    if (this.measure) request.measure = true;
    if (this.wake) request.wake = true;
    if (this.look) request.look = true;
    if (this.epoch === undefined) request.font = this.parts.font;
    if (this.epoch !== epoch) request.params = params;
    if (catalogue === 'clear') request.catalogue = empty;
    if (catalogue === 'publish') request.publishCatalogue = true;
    if (this.bodies !== bodies) request.bodies = bodies;
    if (things && this.edits !== edits) request.items = { override: things.override,
      entries: Array.from(things.index.all(), ({ cell, kind, item }) => ({ cell, kind: kind.id, item })) };
    this.start().postMessage(request);
    this.numbers.requests++;
    this.sent = key; this.address = address; this.epoch = epoch; this.bodies = bodies; this.edits = edits; this.time = time;
    this.busy = true;
    this.wake = this.measure = this.look = false;
    this.queued = undefined;
  }

  /** `began`: when the page began this frame. What is on show stays until the next scene has something to show. */
  render(visit: Visit, force: boolean, began: number) {
    const { paramsEpoch: epoch, camera, address } = visit, frames = visit.flightFrames();
    const start = performance.now(), { numbers, telemetry } = this;
    numbers.prepareMs = start - began;
    const eye = cameraViewKey(camera);
    if (this.lastEye && eye !== this.lastEye) numbers.movingFrames++;
    this.ask(visit, frames, eye);
    this.lastEye = eye;
    numbers.receiveMs = this.receivedMs;
    this.receivedMs = 0;
    numbers.chooseMs = performance.now() - start;
    const { answer } = this, shown = answer?.epoch === epoch && answer.reading.eye.address === address;
    numbers.late = Number(this.busy || !!this.queued || !shown) + (answer?.late ?? 0);
    telemetry.stands = shown;
    telemetry.held = !shown;
    telemetry.waiting = telemetry.unfinished = !!numbers.late;
    if (answer) {
      const view = shown ? { camera, frames } : answer.reading.eye;
      const done = this.draw(this.scene, view.camera, view.frames, force || !!this.onFree || !shown, start, answer.reading, shown && !numbers.late);
      done?.catch(() => { /* `finished` and the context hear it. */ });
      if (done && !answer.coarse) this.startup.detailMs ||= performance.now() - this.started;
    }
    if (this.memory) for (const host of this.hosts.readings) this.memory[host.name] = host.bytes;
    telemetry.cpuMs = telemetry.frameMs = numbers.pageMs = performance.now() - start + numbers.receiveMs + numbers.prepareMs + numbers.advanceMs;
    return telemetry;
  }

  /** Places and draws a scene, this one's or a film's, through the hosts of the picture. */
  draw(scene: FlatScene, camera: CameraState, frames: FlightFrames, force: boolean, start: number, reading?: FrameReading, whole = !this.numbers.late) {
    if (!showFrame(this.hosts, { scene, camera, frames, force }, reading)) return;
    this.rate(start);
    if (this.numbers.firstMs === null) {
      this.numbers.firstMs = performance.now() - this.started;
      if (reading) this.startup.firstDrawMs = reading.ms.place + reading.ms.draw;
    }
    const done = this.gpu.lease!.device.queue.onSubmittedWorkDone();
    this.pending++;
    void done.then(this.finished, this.finished);
    this.gpu.submitted(done, true, whole);
    return done;
  }

  destroy() {
    this.closed = true;
    this.worker?.terminate();
    if (this.gpu.population) this.gpu.population.onChange = undefined;
  }
}
