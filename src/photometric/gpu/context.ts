import { heard } from '../../core/spawn';
import type { Progress } from '../../progress';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../generated/abi';
import { TARGET_MAX_TILE_PAIRS, TURB_3D_RES } from '../generated/config';
import type { BodyScene } from '../body/scene';
import { GpuMemoryTracker } from './memory-tracker';
import { deviceSignature, forgetUnsafe, markUnsafe, safeArea } from './recovery';
import { Things } from '../../engine/things';
import { Faults } from './faults';
import { deviceMemoryBudget } from './memory-budget';

export type Status = (message: string, act?: () => void, label?: string) => void;
/**
 * For an interface: what the engine is doing, in one word and one short sentence. Sent as the window event `almagest:engine` whenever either
 * changes, and kept in `GpuContext.engine` for who comes later. `act` is there when only a click can help; `label` names it.
 */
export type EngineState = 'starting' | 'running' | 'recovering' | 'stopped';
export interface EngineNews { state: EngineState; text: string; act?: () => void; label?: string; /** Only how far something is; the state is as it was. */ progress?: Progress }
export const ENGINE_EVENT = 'almagest:engine';
export type Phase = 'starting' | 'ready' | 'reconnecting' | 'failed' | 'closed';
export type Fault = 'unknown' | 'destroy' | 'adapter' | 'fallback' | 'limits' | 'pipeline' |
  'canvas' | 'hdr' | 'oom' | 'heap' | 'map' | 'slow';

export function devicePlan(adapter: GPUAdapter, pressure: number) {
  const l = adapter.limits;
  // Spill sorting and the telescope FFT use the full baseline compute profile.
  const minimum = {
    maxStorageBuffersPerShaderStage: 8, maxComputeWorkgroupStorageSize: 16384,
    maxComputeInvocationsPerWorkgroup: 256, maxComputeWorkgroupSizeX: 256,
    maxComputeWorkgroupSizeY: 16, maxTextureDimension3D: TURB_3D_RES,
    maxTextureDimension2D: 1024, maxBufferSize: 32 << 20,
    maxStorageBufferBindingSize: 32 << 20, maxComputeWorkgroupsPerDimension: 8192,
  };
  for (const [name, required] of Object.entries(minimum)) {
    if (l[name as keyof typeof minimum] < required) throw new Error(`Graphics limit ${name} requires ${required}`);
  }
  const storage = Math.min(l.maxBufferSize, l.maxStorageBufferBindingSize, TARGET_MAX_TILE_PAIRS * 4);
  const tier = pressure;
  const optional: GPUFeatureName[] = ['timestamp-query', 'float32-blendable'];
  return {
    tier,
    descriptor: {
      requiredFeatures: tier ? [] : optional.filter(f => adapter.features.has(f)),
      requiredLimits: { maxStorageBufferBindingSize: storage, maxBufferSize: Math.min(l.maxBufferSize, 256 << 20) },
    },
  };
}

/** The render size for a canvas: device limits, the quality tier and a learned safe area (pixels). */
export function viewport(width: number, height: number, limits: GPUSupportedLimits, tier: number, maxArea = Infinity) {
  if (![width, height].every(Number.isFinite)) throw new Error('Invalid canvas dimensions');
  width = Math.max(64, width);
  height = Math.max(64, height);
  const side = Math.min(limits.maxTextureDimension2D, 8192);
  const budget = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize, 128 << 20) / (16 * 2 ** tier);
  const scale = Math.min(1 / 1.5 ** tier, side / width, side / height, Math.sqrt(budget / (width * height)),
    Math.sqrt(maxArea / (width * height)));
  const w = Math.max(64, Math.floor(width * scale));
  const stride = Math.ceil(w / 16) * 16;
  return {width: w, height: Math.max(64, Math.min(Math.floor(budget / stride), Math.floor(height * scale)))};
}

export class MemoryPressure extends Error {}

/** The browser lost the device without our asking. `unknown` is unexplained: iOS ending long GPU work, a GPU process crash. */
export class DeviceLoss extends Error {
  constructor(readonly reason: GPUDeviceLostReason, readonly detail: string) {
    super(`Graphics device lost (${reason})${detail ? `: ${detail}` : ''}`);
  }
}

// Stats accumulate across frames and device recovery so short-lived faults are observable.
export function sanitise(values: Float32Array, notice: (message: string) => void, stats?: {nonFiniteCount: number}) {
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) {
      values[i] = 0;
      count++;
    }
  }
  if (stats) stats.nonFiniteCount += count;
  if (count) notice('Non-finite pixel or colour values detected and replaced with zero.');
  return values;
}

// A packed seed or spectral pair may look like a NaN as f32. Only inspect
// floating-point fields, before invalid geometry reaches the hierarchy.
export function sanitiseSplats(data: Float32Array, count: number, notice: (message: string) => void) {
  let invalid = false;
  for (let i = 0; i < count * RADIATIVE_SPLAT_3D_FLOATS; i += RADIATIVE_SPLAT_3D_FLOATS) {
    for (let j = 0; j <= Word.log_amp; j++) {
      if (j === Word.meta || Number.isFinite(data[i+j])) continue;
      invalid = true;
      data[i+j] = 0;
      data[i+Word.log_amp] = -80;
    }
  }
  if (invalid) notice('Non-finite splats detected and suppressed.');
}

/** Commands or an object the device refused: our mistake, and the device is as good as before. `where` is the scope that saw it. */
export class Refused extends Error {
  constructor(readonly where: string, readonly detail: string) {
    super(`${where || 'A command'} failed: ${detail}`);
  }
}

const outOfMemory = (error: unknown, message: string) => error instanceof MemoryPressure || /out of memory/i.test(message) ||
  (error instanceof RangeError && /memory pressure|allocation|array buffer|typed array length/i.test(message));

// A lease is one set of resources on one device. Never hold an error scope across an await:
// concurrent readbacks and the display loop share the device's scope stack.
export class Lease {
  active = true;
  /** Raised when memory was freed: what was asked for before that is no news. */
  relief = 0;
  /** Refusals by the device since this lease began. */
  refusals = 0;
  private readonly pending = new Set<Promise<void>>();

  // A completed submit may still have failed validation. Only acknowledge a
  // restored frame once its scopes have reported as well.
  async settled() {
    await Promise.all(this.pending);
    this.check();
  }

  constructor(readonly device: GPUDevice, readonly tier: number, readonly fail: (error: unknown) => void) {}

  check() {
    if (!this.active) throw new DOMException('Graphics device changed', 'AbortError');
  }

  async map(buffer: GPUBuffer) {
    try {
      await buffer.mapAsync(GPUMapMode.READ);
      this.check();
    } catch (error) {
      buffer.destroy();
      if (this.active) this.mapFailed();
      throw error;
    }
  }

  mapFailed() {
    // A lost device rejects pending maps too. Its loss notification comes first.
    setTimeout(() => { if (this.active) this.fail(new Error('Readback mapping failed')); }, 50);
  }

  scope<T>(label: string, create: () => T): T {
    this.check();
    const device = this.device, relief = this.relief;
    const filters: GPUErrorFilter[] = ['out-of-memory', 'internal', 'validation'];
    for (const filter of filters) device.pushErrorScope(filter);
    try {
      return create();
    } catch (error) {
      if (error instanceof RangeError || error instanceof MemoryPressure) throw error;
      throw new Error(`${label} failed: ${String(error)}`, { cause: error });
    } finally {
      const results = filters.reverse().map(() => device.popErrorScope());
      const validation = Promise.all(results).then(errors => {
        // After memory was freed, errors about what could not be made before are settled.
        if (!this.active || relief !== this.relief) return;
        const error = errors.find(Boolean);
        if (error) this.refusals++;
        if (errors[2]) this.fail(new MemoryPressure(`GPU memory pressure during ${label}`));
        else if (error) this.fail(new Refused(label, error.message));
      }, () => { /* The device is gone, and says so itself. */ });
      this.pending.add(validation);
      void validation.then(() => this.pending.delete(validation), this.fail);
    }
  }
}

/** Where the start's time goes, for ?record, tools and the browser's own timeline. */
const mark = (what: string) => { try { performance.mark(`engine: ${what}`); } catch { /* No timeline here. */ } };

/** Clean drawing after which a loss is forgotten: the smaller area it taught, and the count of attempts. */
export const GOOD_MS = 10 * 60_000;
/** A loss this soon after an error of our own says nothing about the machine. */
const OUR_FAULT_MS = 10_000;
/** Rebuilds, or connections, in a row without one good frame between them. */
const ATTEMPTS = 3;
/** The browser may take long to answer while its graphics process is busy: say so after the first, give up after the second. */
const ANSWER_MS = 15_000, GIVE_UP_MS = 60_000;

/**
 * Owns the connection to the graphics device. What went wrong decides what happens (docs/graphics-errors.md):
 *
 * - our own errors (a refused pass, an exception in a frame) cost that pass or frame, never the device (faults.ts);
 * - too little memory: caches go, in a fixed order, then the resources are made again on the same device for less;
 * - only the browser's own `device.lost` is a loss, and only then is a new device asked for.
 */
export class GpuContext {
  generation = 0;
  bodies: BodyScene | null = null;
  /** What stands on its worlds (engine/things.ts). */
  readonly things = new Things();
  /** What stands in for the painted deep field, or nothing (universe/sky.ts). */
  universe: import('../../universe/sky').SkySource | null = null;
  /** Layers of the store of ground pages, 1 to 4, 66 MB each; read when the first ground comes. */
  landLayers?: number;
  /** A deferred telescope plan is ready. The session draws again. */
  onOpticsReady?: () => void;
  phase: Phase = 'starting';
  lease?: Lease;
  paused = false;
  forceSdr = false;
  compactSort = false;
  frames = 0;
  nonFiniteCount = 0;
  /** Tracked buffer and texture bytes of the current device. */
  memory?: GpuMemoryTracker;
  /** The adapter of the current device, for device records. */
  adapter?: GPUAdapter;
  /** The message of the last failure, for loss reports. */
  lastError = '';
  /** The message that ended the last working device (a later reconnect error does not replace it). */
  lastLoss = '';
  /**
   * The browser refuses new adapters after a device existed on this page
   * (WebKit, for the rest of the page's life): only a reload recovers.
   */
  adapterGone = false;
  /** Reload the page to recover. Returns false when it will not, unless `asked` by a click. */
  onAdapterGone?: (asked?: boolean) => boolean;
  /** Free something: caches and stores in a fixed order. Returns what went, or null when nothing is left to free. */
  onPressure?: () => string | null;
  /** Commands that were already counted as done were not: whatever they were to make must be made again. */
  onForget?: () => void;
  /** The last good picture, to stand in while there is none. */
  picture?: { show(cover?: boolean): void };
  /** A frame came back without errors. */
  onGood?: () => void;
  /** Build identity for learned limits; a new build relearns them. */
  buildId = '';
  /** Pixels of the last display frame: the area an unexplained loss is charged to. */
  renderArea = 0;
  /** Largest render area this device held before an unexplained loss (persisted), or null. */
  safeArea: number | null = null;
  /** The benchmark probes larger canvases itself: do not clamp to safeArea. */
  probeArea = false;
  /** Star generation worker restarts on this page (across devices), and the last reason. */
  workerRestarts = 0;
  workerReason: string | null = null;
  /** Our own errors on this device, and what they cost. */
  readonly faults = new Faults();
  /** Connections, rebuilds on the same device and times memory was freed, for reports. */
  devices = 0; rebuilds = 0; reliefs = 0;
  engine: EngineNews = { state: 'starting', text: 'Starting.' };
  private signature = '';
  private leased = false;

  sanitise(values: Float32Array) {
    return sanitise(values, this.notice, this);
  }

  onChange = () => {};
  // Unlike the backoff counter this survives successful frames and lease changes.
  private recoveryCount = 0;
  private failures = 0;
  private pressure = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private fault?: Fault;
  private reducedFeatures = false;
  private reason = '';
  private seen = new WeakSet<object>();
  /** Drawing time without a loss, and when the last good frame was. */
  private goodMs = 0; private goodAt = 0;
  private lossAt = -Infinity;

  constructor(
    private readonly build: (lease: Lease) => void | Promise<void>,
    private readonly discard: () => void,
    private readonly status: Status,
    readonly notice: (message: string) => void,
    // Set by the golden harness at build time, before the first app or headless frame.
    readonly captureMode = import.meta.env.VITE_ALMAGEST_CAPTURE === '1',
  ) {}

  get telemetry() {
    return {
      captureMode: this.captureMode,
      gpuTier: this.lease?.tier ?? null,
      reducedFeatures: this.reducedFeatures,
      recoveryCount: this.recoveryCount,
    };
  }

  /** Tell the interface, once a change. An empty text while running takes the line on the screen away. */
  private tell(state: EngineState, text: string, act?: () => void, label = 'Retry') {
    const was = this.engine;
    if (was.state !== state || was.text !== text) {
      this.engine = act ? { state, text, act, label } : { state, text };
      if (typeof CustomEvent !== 'undefined') globalThis.dispatchEvent?.(new CustomEvent<EngineNews>(ENGINE_EVENT, { detail: this.engine }));
    }
    if (act) this.status(text, act, label); else this.status(state === 'running' || this.phase === 'closed' && state === 'stopped' ? '' : text);
  }

  downgrade(message: string) {
    // The batch renderer collects console warnings, including after its last telemetry poll.
    console.warn('[Almagest GPU]', message);
    this.notice(message);
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    this.goodAt = 0;
    if (!paused && this.phase === 'reconnecting' && !this.timer) this.ask();
    this.onChange();
  }

  /** Let go of the resources, and of the device when it is gone or the viewer closes. */
  private release(device: boolean): GPUDevice | undefined {
    clearTimeout(this.timer);
    this.timer = undefined;
    const old = this.lease;
    this.lease = undefined;
    this.generation++;
    if (!old) return undefined;
    old.active = false;
    try { this.discard(); } finally {
      if (device) old.device.destroy();
      else this.memory?.destroyAll();
    }
    return old.device;
  }

  close() {
    this.phase = 'closed';
    this.release(true);
    this.tell('stopped', 'Closed.');
    this.onChange();
  }

  // ---------------------------------------------------------------- a device

  async connect() {
    if (this.phase === 'closed' || this.lease) return;
    const generation = ++this.generation;
    this.phase = 'starting';
    const current = () => generation === this.generation;
    // Boot awaits this. It goes on after a while even if the browser never answers. The question stays open: a second one
    // would only queue behind it, and a device that comes late is taken.
    let slow: ReturnType<typeof setTimeout>, end: ReturnType<typeof setTimeout>;
    const patience = new Promise<void>(resolve => {
      slow = setTimeout(() => { if (current() && !this.lease) this.tell('starting', 'Waiting for the graphics device.'); resolve(); }, ANSWER_MS);
      end = setTimeout(() => { if (current() && !this.lease) this.tell('stopped', 'The browser does not answer the request for a graphics device.', () => this.reload(), 'Reload'); }, GIVE_UP_MS);
    });
    const answered = () => { clearTimeout(slow); clearTimeout(end); };
    const run = this.acquire(current).then(lease => { answered(); return lease && this.buildOn(lease); }, error => { answered(); if (current()) this.fail(error); });
    await Promise.race([run, patience]);
  }

  /** Asks once more for a device after this page has given up asking. Whether it does: not while it still asks or has one. */
  askAgain(): boolean {
    if (this.phase !== 'failed' || this.lease) return false;
    this.failures = 0;
    this.phase = 'reconnecting';
    if (!this.paused) this.ask();
    return true;
  }

  private reload() { if (!this.onAdapterGone?.(true)) globalThis.location?.reload(); }

  /** connect(), for who does not wait for it. What it cannot settle itself is an error of our own: said, and never a wait without end. */
  private ask() {
    this.connect().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.faults.say(`Asking for the graphics device: ${error instanceof Error && error.stack || message}`);
      if (!this.lease && this.phase === 'starting') this.stop(`Graphics unavailable. ${message}`);
    });
  }

  private async acquire(current: () => boolean): Promise<Lease | undefined> {
    // Adapters are single-use, even if the previous requestDevice failed.
    const injected = this.fault === 'adapter';
    const adapter = injected ? null :
      await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!current()) return;
    if (!adapter && !injected && this.leased) {
      this.adapterGone = true;
      // A browser that restarts its graphics process has none for a moment. Asked twice in vain, only a new page helps.
      if (this.failures >= 2 && this.onAdapterGone?.()) {
        this.phase = 'closed';
        this.tell('recovering', 'Reloading the page to get the graphics device back.');
        return;
      }
    }
    if (!adapter) throw new Error('No graphics adapter available');
    if (this.fault === 'limits') throw new Error('Graphics limit maxComputeWorkgroupStorageSize');
    mark('adapter');
    const {descriptor} = devicePlan(adapter, this.pressure);
    if (this.reducedFeatures) descriptor.requiredFeatures = [];
    const device = await adapter.requestDevice(descriptor).catch(error => {
      if (current()) this.reducedFeatures = true;
      throw error;
    });
    if (!current()) { device.destroy(); return; }
    mark('device');
    this.devices++;
    this.memory = new GpuMemoryTracker(device);
    this.adapter = adapter;
    this.leased = true;
    this.adapterGone = false;
    const screen = globalThis.screen ?? {width: 0, height: 0};
    this.signature = deviceSignature(adapter.info, screen, globalThis.devicePixelRatio ?? 1, this.buildId);
    this.safeArea = safeArea(this.signature);
    const mine = () => this.lease?.device === device;
    device.addEventListener('uncapturederror', event => {
      event.preventDefault();
      if (mine()) this.fail(event.error instanceof GPUOutOfMemoryError ? new MemoryPressure('GPU allocation') : new Refused('', event.error.message));
    });
    const lease = this.take(device);
    heard(device.lost.then(info => {
      // Ours is let go first (release), so only a loss from outside arrives here.
      if (mine()) this.fail(new DeviceLoss(info.reason, info.message));
    }), 'A lost graphics device could not be dealt with');
    return lease;
  }

  private take(device: GPUDevice): Lease {
    this.lean = false;
    const lease = this.lease = new Lease(device, this.pressure, error => { if (this.lease === lease) this.fail(error); });
    this.frames = 0;
    return lease;
  }

  private async buildOn(lease: Lease) {
    try {
      if (this.fault === 'canvas') throw new Error('Canvas configuration failed');
      if (this.fault === 'pipeline') throw new Error('Pipeline rasterTiles failed');
      await this.build(lease);
      await lease.settled();
      if (this.lease !== lease) return;
      this.phase = 'ready';
      mark('built');
      if (this.reducedFeatures) this.downgrade('Optional GPU features disabled after device request failed.');
      if (lease.tier) this.downgrade(`${this.reason || 'Graphics limits'} — reduced splat budget, tile cache and resolution (level ${lease.tier}).`);
      this.onChange();
    } catch (error) {
      if (this.lease === lease) this.fail(error);
    }
  }

  /** Every resource again, on the device we have. */
  private rebuild(why: string) {
    this.picture?.show();
    const device = this.release(false)!;
    this.rebuilds++;
    this.faults.reset();
    this.phase = 'starting';
    this.tell('recovering', 'Setting the graphics up again.');
    console.warn('[Almagest GPU]', `Set up again on the same device: ${why}`);
    const lease = this.take(device), wait = 250 * 2 ** Math.max(0, this.failures - 1);
    this.onChange();
    if (!this.failures) heard(this.buildOn(lease), 'Setting the graphics up ended in an error');
    else this.timer = setTimeout(() => { this.timer = undefined; if (this.lease === lease) heard(this.buildOn(lease), 'Setting the graphics up ended in an error'); }, wait);
  }

  // ---------------------------------------------------------------- what went wrong

  fail(error: unknown) {
    if (this.phase === 'closed' || this.phase === 'failed' || this.phase === 'reconnecting') return;
    if (error instanceof DOMException && error.name === 'AbortError') return;
    if (error && typeof error === 'object') { if (this.seen.has(error)) return; this.seen.add(error); }
    const message = error instanceof Error ? error.message : String(error);
    this.lastError = message;
    if (error instanceof DeviceLoss) return this.lost(error);
    if (!this.lease) return this.unconnected(message);
    if (outOfMemory(error, message)) return this.relieve(message);
    if (!this.compactSort && /Pipeline (sortTilesPipe|spillPipe)/.test(message)) {
      this.compactSort = true;
      this.notice('Using smaller tile sorting groups for this device.');
      return this.rebuild(message);
    }
    if (!this.forceSdr && (message.includes('HDR') || message.includes('Pipeline skyDisplayPipe'))) {
      this.forceSdr = true;
      this.downgrade('Extended range unavailable — using SDR.');
      return this.onChange();
    }
    if (error instanceof Refused) return this.refused(error);
    if (this.phase === 'starting') return this.unbuilt(message);
    this.faults.say(message + (error instanceof Error && error.stack ? `\n${error.stack}` : ''));
  }

  /** An exception ended our own frame. It is given up; the device and everything on it stay. */
  frameFailed(error: unknown) {
    if (this.phase !== 'ready' || error instanceof DOMException && error.name === 'AbortError') return;
    if (error instanceof DeviceLoss) return this.fail(error);
    if (error && typeof error === 'object') { if (this.seen.has(error)) return; this.seen.add(error); }
    const message = error instanceof Error ? error.message : String(error);
    if (outOfMemory(error, message) || /HDR|Pipeline (sortTilesPipe|spillPipe|skyDisplayPipe)/.test(message)) {
      this.seen.delete(error as object);
      return this.fail(error);
    }
    this.lastError = message;
    this.faults.throw(error);
    this.onForget?.();
    this.sayStopped();
  }

  private refused(error: Refused) {
    // While the resources are made, a refused object only matters to the pass that needs it.
    const building = this.phase === 'starting', { where } = error;
    if (building) return this.faults.say(error.message);
    const again = this.faults.refuse(where, error.detail);
    // Refused whole or in one of its pieces, the frame counts as missing: also what later frames count on, such as bricks and maps
    // marked as made. A pass sent alone may have marked some too.
    if (/^(Display frame|Readback|pass ')/.test(where)) this.onForget?.();
    // Also after a pass that was sent alone: those behind it have drawn already, from what an earlier frame left.
    if (/^(Display frame|pass ')/.test(where)) this.picture?.show(true);
    this.sayStopped();
    if (again) this.onChange();
  }

  private sayStopped() {
    if (this.faults.stopped) this.tell('stopped', `This view cannot be drawn in full: ${this.faults.stopped.length > 300 ? `${this.faults.stopped.slice(0, 90)} ... ${this.faults.stopped.slice(-200)}` : this.faults.stopped}`, () => this.rebuild('asked for'), 'Try again');
  }

  /** A frame drew nothing, for want of a pass that is left out. */
  noPicture(pass: string) { this.faults.blank(pass); this.picture?.show(true); this.sayStopped(); }

  /** Free memory, first what is only kept to save time, at last quality. */
  private relieve(message: string) {
    const lease = this.lease!;
    lease.relief++;
    this.reliefs++;
    const gone = this.phase === 'ready' ? this.onPressure?.() : null;
    if (gone) {
      console.warn('[Almagest GPU]', `${message}. Freed: ${gone}.`);
      this.onChange();
      return;
    }
    if (lease.tier >= 2) {
      this.unbuilt(message);
      return;
    }
    this.pressure = lease.tier + 1;
    this.reason = message || 'Memory pressure';
    this.rebuild(message);
  }

  /** The resources could not be made on a healthy device. */
  private unbuilt(message: string) {
    if (++this.failures <= ATTEMPTS) return this.rebuild(message);
    this.stop(`Graphics unavailable. ${message}`);
  }

  /** No device came. */
  private unconnected(message: string) {
    this.recoveryCount++;
    console.warn('[Almagest GPU]', `Recovery #${this.recoveryCount}: ${message}`);
    this.release(true);
    if (++this.failures > ATTEMPTS) {
      return this.adapterGone
        ? this.stop('The browser took the graphics device away and gives this page no new one. Reloading the page brings it back; the view is kept.', () => this.reload(), 'Reload')
        : this.stop(`Graphics unavailable. ${message}`);
    }
    this.reconnect();
  }

  /** The browser took the device. Nothing of the scene lives on it alone. */
  private lost(loss: DeviceLoss) {
    this.lastLoss = loss.message;
    this.recoveryCount++;
    console.warn('[Almagest GPU]', `Recovery #${this.recoveryCount}: ${loss.message}`);
    const now = performance.now(), ours = now - this.faults.lastAt < OUR_FAULT_MS;
    // Unexplained, while drawing, and not after an error of ours: the work may have been too much for this machine.
    if (loss.reason !== 'destroyed' && !ours && !this.paused && this.renderArea > 0 && this.signature) {
      this.safeArea = markUnsafe(this.signature, this.renderArea);
      // A second one although the picture is smaller: fewer stars too.
      if (now - this.lossAt < GOOD_MS) { this.pressure = Math.min(2, this.pressure + 1); this.reason = loss.message; }
      this.lossAt = now;
    }
    this.goodMs = 0;
    this.picture?.show();
    this.release(true);
    this.faults.reset();
    if (++this.failures > ATTEMPTS) return this.stop(`Graphics unavailable. ${loss.message}`);
    this.reconnect();
  }

  private reconnect() {
    this.phase = 'reconnecting';
    this.tell('recovering', 'The browser took the graphics device away. Asking for a new one.');
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (!this.paused) this.ask();
    }, 250 * 2 ** (this.failures - 1));
    this.onChange();
  }

  /** Nothing more by itself: a sentence and a button. */
  private stop(message: string, act?: () => void, label?: string) {
    const device = this.lease && this.release(false);
    this.phase = 'failed';
    this.tell('stopped', message, act ?? (() => {
      if (this.phase !== 'failed') return;
      this.fault = undefined;
      this.failures = 0;
      if (device) { this.phase = 'starting'; this.tell('recovering', 'Setting the graphics up again.'); heard(this.buildOn(this.take(device)), 'Setting the graphics up ended in an error'); return; }
      this.phase = 'reconnecting';
      this.tell('recovering', 'Asking for a graphics device.');
      if (!this.paused) this.ask();
    }), label);
    this.onChange();
  }

  /** `shown` false: the frame drew no picture (it waits for shaders), so it does not count as one. */
  submitted(done: Promise<void>, shown = true) {
    const lease = this.lease!, refusals = lease.refusals;
    void done.then(() => lease.settled()).then(() => {
      if (!lease.active || !shown) return;
      if (!this.frames++) mark('first picture');
      this.failures = 0;
      if (lease.refusals !== refusals) return;
      this.faults.clean();
      if (!this.faults.stopped) this.tell('running', '');
      this.onGood?.();
      this.good();
    }, error => { if (lease.active) lease.fail(error); });
  }

  /** Before the machine runs short (a phone ends the page, a card with 8 GB starts to swap): the same steps as after a refusal, one a frame, then no more. */
  private watchMemory() {
    const held = this.memory?.liveBytes ?? 0;
    if (held <= this.mostBytes || this.lean) return;
    const gone = this.onPressure?.();
    if (!gone) { this.lean = true; return; }
    this.reliefs++;
    console.warn('[Almagest GPU]', `${Math.round(held / 1e6)} MB are held, more than the ${Math.round(this.mostBytes / 1e6)} MB meant for this machine. Freed: ${gone}.`);
    this.onChange();
  }
  /** Tracked bytes the engine means to stay under: three quarters of the machine's budget (memory-budget.ts). */
  mostBytes = .75 * deviceMemoryBudget().budgetBytes;
  /** Nothing is left to free on these resources. */
  private lean = false;

  /** Time in which frames came back well; pauses do not count. */
  private good() {
    const now = performance.now();
    this.watchMemory();
    if (this.goodAt) this.goodMs += Math.min(1000, now - this.goodAt);
    this.goodAt = now;
    if (this.goodMs < GOOD_MS) return;
    this.goodMs = 0;
    if (this.safeArea !== null) { forgetUnsafe(this.signature); this.safeArea = null; this.onChange(); }
  }

  inject(fault: Fault) {
    switch (fault) {
      case 'destroy': this.lease?.device.destroy(); return;
      case 'hdr': this.forceSdr = true; this.downgrade('Extended range unavailable — using SDR.'); this.onChange(); return;
      case 'heap': this.fail(new RangeError('Catalogue allocation failed')); return;
      case 'slow': return;
      case 'map': this.fail(new Error('Readback mapping failed')); return;
      case 'oom': this.fail(new MemoryPressure('GPU memory pressure')); return;
      default: this.fault = fault; this.fail(new DeviceLoss('destroyed', 'test'));
    }
  }
}
