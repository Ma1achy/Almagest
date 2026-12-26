import { cameraViewKey, type CameraState, type FlightFrames } from '../core/camera';
import { spawn } from '../core/spawn';
import { holdPage } from '../kinds/planet/land/held';
import { takeMap } from '../kinds/planet/living/relief';
import type { DebugOverlayConfig, ProceduralGalaxyParams } from '../makers/galaxy/types';
import type { BareAnswer, BareMessage, BareRequest } from './bare-choice';
import type { BodyScene } from './body/scene';
import { FlatScene, type BitmapFont } from './flat-scene';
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
  private readonly worker: Worker;
  private sent = '';
  private epoch?: number;
  private bodies?: BodyScene | null;
  private catalogue?: Float64Array;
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

  constructor(readonly host: FlatHost, private readonly gpu: GpuContext, private readonly font: BitmapFont) {
    this.telemetry.hasTimestampQuery = !!host.time;
    this.worker = spawn('Bare', () => new Worker(new URL('./bare.worker.ts', import.meta.url), { type: 'module' }), why => {
      this.failed = true; this.busy = false; this.numbers.error = why;
      this.gpu.onOpticsReady?.();
    });
    this.worker.onmessage = ({ data }: MessageEvent<BareMessage>) => this.receive(data);
    gpu.things.onChange = () => gpu.onOpticsReady?.();
  }

  get ready() { return !!this.structure && !this.failed; }
  get saturated() { return this.pending >= 2; }
  *heldStars() { yield this.base; yield this.dynamic; }

  private receive(data: BareMessage) {
    if (this.closed) return;
    const start = performance.now();
    if ('wake' in data) {
      if (data.map) takeMap(data.map);
      if (data.page) {
        const { land, radiusM, name, page } = data.page;
        holdPage(land, radiusM, name, page);
      }
      this.wake = true;
    } else {
      this.busy = false;
      this.answer = data;
      const { scene, numbers, telemetry } = this;
      scene.spaces.length = 0;
      for (const space of data.spaces) scene.spaces.push(space);
      for (let i = 0; i < data.edits.length; i++) {
        const edit = data.edits[i];
        if (edit) scene.groups[i]!.apply(edit);
      }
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
    const catalogue = universe?.flatCatalogue?.() ?? empty;
    const key = [cameraViewKey(camera), debug.showOctree, debug.fillCells, debug.octreeChannel,
      debug.showAxesAndDustBox, universe?.empty].join('/');
    if (!this.wake && key === this.sent && epoch === this.epoch && bodies === this.bodies &&
        catalogue === this.catalogue && things.edits === this.edits) return;
    const request: BareRequest = { epoch, viewChanged: key !== this.sent || this.epoch !== epoch,
      camera, frames: { scene: frames.scene, known: frames.known }, debug, empty: !!universe?.empty };
    if (this.epoch === undefined) request.font = this.font;
    if (this.epoch !== epoch) {
      this.base = this.dynamic = new Float32Array(0);
      request.params = params;
      this.structure = undefined;
    }
    if (this.catalogue !== catalogue) request.catalogue = catalogue;
    if (this.bodies !== bodies) request.bodies = bodies;
    if (this.edits !== things.edits) request.items = { override: things.override,
      entries: Array.from(things.index.all(), ({ cell, kind, item }) => ({ cell, kind: kind.id, item })) };
    this.worker.postMessage(request);
    this.sent = key; this.epoch = epoch; this.bodies = bodies; this.catalogue = catalogue; this.edits = things.edits;
    this.busy = true;
    this.wake = false;
  }

  render(params: ProceduralGalaxyParams, epoch: number, camera: CameraState, frames: FlightFrames, debug: DebugOverlayConfig, force: boolean) {
    const start = performance.now(), { numbers, host, telemetry, gpu } = this;
    this.choose(params, epoch, camera, frames, debug);
    numbers.receiveMs = this.receivedMs;
    this.receivedMs = 0;
    numbers.chooseMs = performance.now() - start;
    numbers.late = Number(this.busy) + (this.answer?.late ?? 0);
    const shown = this.epoch === epoch && !!this.answer && !!this.structure;
    telemetry.stands = shown;
    telemetry.held = !shown;
    telemetry.waiting = telemetry.unfinished = !!numbers.late;
    if (shown && host.draw(this.scene, camera, frames, force)) {
      this.rate(start);
      numbers.firstMs ??= performance.now() - this.started;
      const done = gpu.lease!.device.queue.onSubmittedWorkDone();
      this.pending++;
      void done.then(this.finished, this.finished);
      gpu.submitted(done, shown, !numbers.late);
    }
    telemetry.cpuMs = telemetry.frameMs = numbers.pageMs = performance.now() - start + numbers.receiveMs + numbers.prepareMs + numbers.advanceMs;
    return telemetry;
  }

  destroy() {
    this.closed = true;
    this.worker.terminate();
    this.host.destroy();
    this.gpu.things.onChange = undefined;
  }
}
