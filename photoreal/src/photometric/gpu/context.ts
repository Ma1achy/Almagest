import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../generated/abi';
import { TARGET_MAX_TILE_PAIRS, TURB_3D_RES } from '../generated/config';
import type { BodyScene } from '../body/scene';
import { GpuMemoryTracker } from './memory-tracker';
import { deviceSignature, markUnsafe, safeArea } from './recovery';

export type Status = (message: string, retry?: () => void) => void;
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

// A lease belongs to exactly one device. Never hold an error scope across an await:
// concurrent readbacks and the display loop share the device's scope stack.
export class Lease {
  active = true;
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
    // A lost device rejects pending maps too. Let its loss notification win
    // before reconnecting at the same quality after a map error.
    setTimeout(() => { if (this.active) this.fail(new Error('Readback mapping failed')); }, 50);
  }

  scope<T>(label: string, create: () => T): T {
    this.check();
    const device = this.device;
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
        if (!this.active) return;
        const error = errors.find(Boolean);
        if (errors[2]) this.fail(new MemoryPressure(`GPU memory pressure during ${label}`));
        else if (error) this.fail(new Error(`${label} failed: ${error.message.slice(-400)}`));
      }, this.fail);
      this.pending.add(validation);
      void validation.then(() => this.pending.delete(validation), this.fail);
    }
  }
}

export class GpuContext {
  generation = 0;
  bodies: BodyScene | null = null;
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
  /** Reload the page to recover; returns false when it will not (the caller keeps the error). */
  onAdapterGone?: () => boolean;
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
  private signature = '';
  private leased = false;

  sanitise(values: Float32Array) {
    return sanitise(values, this.notice, this);
  }

  onChange = () => {};
  // Unlike the backoff counter this survives successful frames and lease changes.
  private recoveryCount = 0;
  private failures = 0;
  /** Message of the last error made by our own frame. */
  private frameError = '';
  private pressure = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private fault?: Fault;
  private reducedFeatures = false;
  private reason = '';

  constructor(
    private readonly build: (lease: Lease) => void | Promise<void>,
    private readonly discard: () => void,
    private readonly status: Status,
    readonly notice: (message: string) => void,
    // Set by the golden harness at build time, before the first app or headless frame.
    readonly captureMode = import.meta.env.VITE_ROSSE_CAPTURE === '1',
  ) {}

  get telemetry() {
    return {
      captureMode: this.captureMode,
      gpuTier: this.lease?.tier ?? null,
      reducedFeatures: this.reducedFeatures,
      recoveryCount: this.recoveryCount,
    };
  }

  downgrade(message: string) {
    // The batch renderer collects console warnings, including after its last telemetry poll.
    console.warn('[Rosse GPU]', message);
    this.notice(message);
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (!paused && this.phase === 'reconnecting' && !this.timer) void this.connect();
    this.onChange();
  }

  private release() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const old = this.lease;
    this.lease = undefined;
    this.generation++;
    if (old) {
      old.active = false;
      try { this.discard(); } finally { old.device.destroy(); }
    }
  }

  close() {
    this.phase = 'closed';
    this.release();
    this.status('');
    this.onChange();
  }

  async connect() {
    if (this.phase === 'closed' || this.lease) return;
    const generation = ++this.generation;
    this.phase = 'starting';
    const current = () => generation === this.generation;
    const fail = (error: unknown) => { if (current()) this.fail(error); };
    // The first attempt is awaited by boot. Let it return even if the GPU
    // process never answers. A late device is destroyed by the generation check.
    let timeout: ReturnType<typeof setTimeout>;
    const deadline = new Promise<void>(resolve => {
      timeout = setTimeout(() => { fail('Graphics connection timed out'); resolve(); }, 15000);
    });
    await Promise.race([this.acquire(current, fail), deadline]);
    clearTimeout(timeout!);
  }

  private async acquire(current: () => boolean, fail: (error: unknown) => void) {
    try {
      // Adapters are single-use, even if the previous requestDevice failed.
      const injected = this.fault === 'adapter';
      const adapter = injected ? null :
        await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!current()) return;
      if (!adapter && !injected && this.leased) {
        this.adapterGone = true;
        if (this.onAdapterGone?.()) {
          this.status('Reloading the page to recover the graphics device…');
          return;
        }
      }
      if (!adapter) throw new Error('No graphics adapter available');
      if (this.fault === 'limits') throw new Error('Graphics limit maxComputeWorkgroupStorageSize');
      const {tier, descriptor} = devicePlan(adapter, this.pressure);
      if (this.reducedFeatures) descriptor.requiredFeatures = [];
      const device = await adapter.requestDevice(descriptor).catch(error => {
        if (current()) this.reducedFeatures = true;
        throw error;
      });
      if (!current()) { device.destroy(); return; }
      this.memory = new GpuMemoryTracker(device);
      this.adapter = adapter;
      this.leased = true;
      this.adapterGone = false;
      const screen = globalThis.screen ?? {width: 0, height: 0};
      this.signature = deviceSignature(adapter.info, screen, globalThis.devicePixelRatio ?? 1, this.buildId);
      this.safeArea = safeArea(this.signature);
      this.lease = new Lease(device, tier, fail);
      this.frames = 0;
      device.addEventListener('uncapturederror', event => {
        event.preventDefault();
        fail(event.error instanceof GPUOutOfMemoryError ? new MemoryPressure('GPU allocation') : event.error.message);
      });
      void device.lost.then(info => {
        // close() invalidates the lease before intentional destruction. An external
        // destroy (including the test harness) still leaves a live viewer to repair.
        fail(info.reason === 'destroyed' ? 'Device destroyed externally' : new DeviceLoss(info.reason, info.message));
      }, fail);
      if (this.fault === 'canvas') throw new Error('Canvas configuration failed');
      if (this.fault === 'pipeline') throw new Error('Pipeline rasterTiles failed');
      const lease = this.lease;
      await this.build(lease);
      await lease.settled();
      if (!current()) return;
      this.phase = 'ready';
      if (this.reducedFeatures) this.downgrade('Optional GPU features disabled after device request failed.');
      if (tier) this.downgrade(`${this.reason || 'Graphics limits'} — reduced splat budget, tile cache and resolution (level ${tier}).`);
      this.onChange();
    } catch (error) {
      fail(error);
    }
  }

  fail(error: unknown) {
    if (this.phase === 'closed' || this.phase === 'failed' || this.phase === 'reconnecting') return;
    const message = error instanceof Error ? error.message : String(error);
    this.lastError = message;
    if (this.lease) this.lastLoss = message;
    if (/Pipeline (sortTilesPipe|spillPipe)/.test(message)) {
      this.compactSort = true;
      this.notice('Using smaller tile sorting groups for this device.');
    }
    if (message.includes('HDR') || message.includes('Pipeline skyDisplayPipe')) {
      this.forceSdr = true;
      this.downgrade('Extended range unavailable — using SDR.');
    }
    if (error instanceof MemoryPressure || /out of memory/i.test(message) ||
        (error instanceof RangeError && /memory pressure|allocation|array buffer|typed array length/i.test(message))) {
      this.pressure = Math.min(2, (this.lease?.tier ?? this.pressure) + 1);
      this.reason = message || 'Memory pressure';
    }
    // An unexplained loss is treated as pressure too: one tier smaller now,
    // and this device keeps a smaller safe area across reloads.
    if (error instanceof DeviceLoss && error.reason !== 'destroyed') {
      this.pressure = Math.min(2, (this.lease?.tier ?? this.pressure) + 1);
      this.reason = message;
      if (this.renderArea > 0 && this.signature) this.safeArea = markUnsafe(this.signature, this.renderArea);
    }
    this.recoveryCount++;
    // An error in our own frame is no lost device. A second one of the same words will not go away by trying again.
    const ours = this.lease !== undefined && !(error instanceof DOMException) &&
      (error instanceof TypeError || error instanceof ReferenceError || message.startsWith('Display frame failed'));
    const again = ours && message === this.frameError;
    if (ours) this.frameError = message;
    if (!ours) console.warn('[Rosse GPU]', `Recovery #${this.recoveryCount}: ${message}`);
    else if (!again) console.error('[Rosse GPU]', `Error in the frame: ${message}`, error instanceof Error ? (error.cause as Error | undefined)?.stack ?? error.stack ?? '' : '');
    this.release();
    if (++this.failures > 3 || again) {
      this.phase = 'failed';
      this.status(again ? `Drawing stopped: the same error twice. ${message}` : `Graphics unavailable. ${message}`, () => {
        if (this.phase !== 'failed') return;
        this.fault = undefined;
        this.failures = 0;
        this.frameError = '';
        this.phase = 'reconnecting';
        this.status('Reconnecting…');
        if (!this.paused) void this.connect();
      });
    } else {
      this.phase = 'reconnecting';
      this.status(ours ? `Error in the frame — drawing again… ${message}` : 'Graphics device lost — reconnecting…');
      this.timer = setTimeout(() => {
        this.timer = undefined;
        if (!this.paused) void this.connect();
      }, 250 * 2 ** (this.failures - 1));
    }
    this.onChange();
  }

  submitted(done: Promise<void>) {
    const lease = this.lease!;
    void done.then(() => lease.settled()).then(() => {
      if (!lease.active) return;
      this.frames++;
      this.failures = 0;
      this.status('');
    }, lease.fail);
  }

  inject(fault: Fault) {
    switch (fault) {
      case 'destroy': this.lease?.device.destroy(); return;
      case 'hdr': this.forceSdr = true; this.downgrade('Extended range unavailable — using SDR.'); this.onChange(); return;
      case 'heap': this.fail(new RangeError('Catalogue allocation failed')); return;
      case 'slow': return;
      case 'map': this.fail(new Error('Readback mapping failed')); return;
      case 'oom': this.fail(new MemoryPressure('GPU memory pressure')); return;
      default: this.fault = fault; this.fail('Graphics device lost');
    }
  }
}
