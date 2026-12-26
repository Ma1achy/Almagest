import { cameraViewKey, type CameraState, type FlightFrames } from '../core/camera';
import { spawn } from '../core/spawn';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { BareAnswer, BareMessage, BareParts, BareRequest } from './bare-choice';
import type { BodyScene } from './body/scene';
import { FlatTransfer } from './flat-transfer';
import { FlatScene } from './flat-scene';
import type { FlatHost } from './flat';
import type { GpuContext } from './gpu/context';
import type { FrameTelemetry } from './renderer';

const empty = new Float64Array(0);

export class BareRenderer {
  readonly scene = new FlatScene();
  readonly numbers = { framesPerSecond: 0, worstMs: 0, p99Ms: 0, late: 0, error: '', workerMs: 0, advanceMs: 0, prepareMs: 0, chooseMs: 0, receiveMs: 0, pageMs: 0, firstMs: null as number | null,
    visited: 0, galaxies: 0, patches: 0, things: 0 };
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
  private epoch?: number;
  private bodies?: BodyScene | null;
  private readonly catalogue = new FlatTransfer(this.scene.marks, edit => {
    if (this.closed) return;
    if (!this.worker) this.start();
    this.worker!.postMessage(edit, [edit.positions.buffer]);
  });
  private edits = -1;
  private busy = false;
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

  constructor(readonly host: FlatHost, private readonly gpu: GpuContext, private readonly parts: BareParts) {
    this.telemetry.hasTimestampQuery = !!host.time;
    gpu.things.onChange = () => gpu.onOpticsReady?.();
  }

  direct(make: () => Worker, failed: (reason: string) => void) {
    this.worker?.terminate();
    this.directed = true;
    return this.worker = spawn('Bare', make, failed);
  }

  private start() {
    this.worker = spawn('Bare', () => this.parts.worker(), why => {
      this.failed = true; this.busy = false; this.numbers.error = why;
      this.gpu.onOpticsReady?.();
    });
    this.worker.onmessage = ({ data }: MessageEvent<BareMessage>) => this.receive(data);
  }

  get ready() { return (this.directed || !!this.structure) && !this.failed; }
  get saturated() { return this.directing || this.pending >= 2; }
  *heldStars() { yield this.base; yield this.dynamic; }

  private receive(data: BareMessage) {
    if (this.closed) return;
    const start = performance.now();
    if ('wake' in data) {
      if (data.news) this.parts.learn(data.news);
      this.wake = true;
    } else {
      this.busy = false;
      this.answer = data;
      const { scene, numbers, telemetry } = this;
      scene.apply(data);
      if (data.structure) { this.structure = data.structure; telemetry.modelRebuilds++; }
      if (data.base) this.base = data.base;
      if (data.dynamic) this.dynamic = data.dynamic;
      if (data.stars) telemetry.starfield = data.stars;
      telemetry.baseSplatCount = data.stars?.baseStarCount ?? 0;
      telemetry.activeSplatCount = scene.marks.count;
      numbers.workerMs = data.workerMs;
      numbers.error = data.error;
      numbers.visited = data.visited; numbers.galaxies = data.galaxies; numbers.patches = data.patches; numbers.things = data.things;
    }
    this.receivedMs += performance.now() - start;
    this.gpu.onOpticsReady?.();
  }

  private choose(params: ProceduralGalaxyParams, epoch: number, camera: CameraState, frames: FlightFrames, debug: DebugOverlayConfig) {
    if (this.busy || this.failed) return;
    const { bodies, things, universe } = this.gpu;
    const catalogue = this.catalogue.choose(debug.hideGalaxies ? undefined : universe?.flatRows?.());
    const key = [cameraViewKey(camera), debug.showOctree, debug.fillCells, debug.octreeChannel,
      debug.showAxesAndDustBox, universe?.empty].join('/');
    if (!this.wake && key === this.sent && epoch === this.epoch && bodies === this.bodies &&
        !catalogue && things.edits === this.edits) return;
    const request: BareRequest = { epoch, viewChanged: key !== this.sent || this.epoch !== epoch,
      camera, frames: { scene: frames.scene, known: frames.known }, debug, empty: !!universe?.empty };
    if (this.epoch === undefined) request.font = this.parts.font;
    if (this.epoch !== epoch) {
      this.base = this.dynamic = new Float32Array(0);
      request.params = params;
      this.structure = undefined;
    }
    if (catalogue === 'clear') request.catalogue = empty;
    if (catalogue === 'publish') request.publishCatalogue = true;
    if (this.bodies !== bodies) request.bodies = bodies;
    if (this.edits !== things.edits) request.items = { override: things.override,
      entries: Array.from(things.index.all(), ({ cell, kind, item }) => ({ cell, kind: kind.id, item })) };
    if (!this.worker) this.start();
    this.worker!.postMessage(request);
    this.sent = key; this.epoch = epoch; this.bodies = bodies; this.edits = things.edits;
    this.busy = true;
    this.wake = false;
  }

  render(params: ProceduralGalaxyParams, epoch: number, camera: CameraState, frames: FlightFrames, debug: DebugOverlayConfig, force: boolean) {
    const start = performance.now(), { numbers, telemetry } = this;
    this.choose(params, epoch, camera, frames, debug);
    numbers.receiveMs = this.receivedMs;
    this.receivedMs = 0;
    numbers.chooseMs = performance.now() - start;
    numbers.late = Number(this.busy) + (this.answer?.late ?? 0);
    const shown = this.epoch === epoch && !!this.answer && !!this.structure;
    telemetry.stands = shown;
    telemetry.held = !shown;
    telemetry.waiting = telemetry.unfinished = !!numbers.late;
    if (shown) void this.draw(this.scene, camera, frames, force, start)?.then(undefined, () => { /* `finished` and the context hear it. */ });
    telemetry.cpuMs = telemetry.frameMs = numbers.pageMs = performance.now() - start + numbers.receiveMs + numbers.prepareMs + numbers.advanceMs;
    return telemetry;
  }

  draw(scene: FlatScene, camera: CameraState, frames: FlightFrames, force: boolean, start: number) {
    if (!this.host.draw(scene, camera, frames, force)) return;
    this.rate(start);
    this.numbers.firstMs ??= performance.now() - this.started;
    const done = this.gpu.lease!.device.queue.onSubmittedWorkDone();
    this.pending++;
    void done.then(this.finished, this.finished);
    this.gpu.submitted(done, true, !this.numbers.late);
    return done;
  }

  destroy() {
    this.closed = true;
    this.worker?.terminate();
    this.host.destroy();
    this.gpu.things.onChange = undefined;
  }
}
