import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../generated/abi';
import { TARGET_MAX_TILE_PAIRS, TURB_3D_RES } from '../generated/config';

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
  const fallback = adapter.info?.isFallbackAdapter || (adapter as GPUAdapter & {isFallbackAdapter?: boolean}).isFallbackAdapter;
  const tier = Math.max(pressure, fallback || storage < 64 << 20 ? 2 : storage < 128 << 20 ? 1 : 0);
  const optional: GPUFeatureName[] = ['timestamp-query', 'float32-blendable'];
  return {
    tier,
    descriptor: {
      requiredFeatures: tier ? [] : optional.filter(f => adapter.features.has(f)),
      requiredLimits: { maxStorageBufferBindingSize: storage, maxBufferSize: Math.min(l.maxBufferSize, 256 << 20) },
    },
  };
}

export function viewport(width: number, height: number, limits: GPUSupportedLimits, tier: number) {
  if (![width, height].every(Number.isFinite)) throw new Error('Invalid canvas dimensions');
  width = Math.max(64, width);
  height = Math.max(64, height);
  const side = Math.min(limits.maxTextureDimension2D, 8192);
  const budget = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize, 128 << 20) / (16 * 2 ** tier);
  const scale = Math.min(1 / 1.5 ** tier, side / width, side / height, Math.sqrt(budget / (width * height)));
  const w = Math.max(64, Math.floor(width * scale));
  const stride = Math.ceil(w / 16) * 16;
  return {width: w, height: Math.max(64, Math.min(Math.floor(budget / stride), Math.floor(height * scale)))};
}

export class MemoryPressure extends Error {}

export function sanitise(values: Float32Array, notice: (message: string) => void) {
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) {
      values[i] = 0;
      count++;
    }
  }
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
    // before treating a rejection as evidence that the scene is too large.
    setTimeout(() => { if (this.active) this.fail(new MemoryPressure('Readback mapping failed')); }, 50);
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
      throw new Error(`${label} failed: ${String(error)}`);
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
  phase: Phase = 'starting';
  lease?: Lease;
  paused = false;
  forceSdr = false;
  compactSort = false;
  frames = 0;
  onChange = () => {};
  // Unlike the backoff counter this survives successful frames and lease changes.
  private recoveryCount = 0;
  private failures = 0;
  private pressure = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private fault?: Fault;
  private slowFrames = 0;
  private costs: number[] = [];
  private level = 0;
  private fastWindows = 0;
  // Leave time for input, compositing and scheduling at 60/30 Hz.
  private readonly mobile = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  private readonly budgetMs = this.mobile ? 26 : 13;

  get renderScale() { return 0.8 ** this.level; }

  private sample(cost: number) {
    // Average adjacent completions (some browsers deliver fences in batches).
    // Cap isolated compilation spikes and require sustained headroom to grow.
    this.costs.push(Math.min(cost, this.budgetMs * 6));
    if (this.costs.length < 8) return;
    const ratio = this.costs.reduce((a,b) => a+b, 0) / (8 * this.budgetMs);
    this.costs.length = 0;
    this.fastWindows = ratio < .52 ? this.fastWindows + 1 : 0;
    const previous = this.level;
    if (ratio > 1.12) this.level = Math.min(this.mobile ? 3 : 7, this.level + (ratio > 2 ? 2 : 1));
    if (this.fastWindows >= 6 && this.level) this.level--;
    if (this.level !== previous) {
      this.fastWindows = 0;
      this.timingEpoch++;
    }
  }
  private lastCompletionMs = 0;
  private timingEpoch = 0;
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
    this.costs.length = 0;
    this.timingEpoch++;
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
      const adapter = this.fault === 'adapter' ? null :
        await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!current()) return;
      if (!adapter) throw new Error('No graphics adapter available');
      if (this.fault === 'limits') throw new Error('Graphics limit maxComputeWorkgroupStorageSize');
      const {tier, descriptor} = devicePlan(adapter, this.fault === 'fallback' ? 2 : this.pressure);
      if (this.reducedFeatures) descriptor.requiredFeatures = [];
      const device = await adapter.requestDevice(descriptor).catch(error => {
        if (current()) this.reducedFeatures = true;
        throw error;
      });
      if (!current()) { device.destroy(); return; }
      this.lease = new Lease(device, tier, fail);
      this.frames = 0;
      this.lastCompletionMs = 0;
      this.level = 0;
      this.fastWindows = 0;
      this.costs.length = 0;
      device.addEventListener('uncapturederror', event => {
        event.preventDefault();
        fail(event.error instanceof GPUOutOfMemoryError ? new MemoryPressure('GPU allocation') : event.error.message);
      });
      void device.lost.then(info => {
        // close() invalidates the lease before intentional destruction. An external
        // destroy (including the test harness) still leaves a live viewer to repair.
        fail(info.reason === 'destroyed' ? 'Device destroyed externally' : 'Graphics device lost');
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
    if (/Pipeline (sortTilesPipe|spillPipe)/.test(message)) {
      this.compactSort = true;
      this.notice('Using smaller tile sorting groups for this device.');
    }
    if (message.includes('HDR') || message.includes('Pipeline skyDisplayPipe')) {
      this.forceSdr = true;
      this.downgrade('Extended range unavailable — using SDR.');
    }
    if (error instanceof MemoryPressure || error instanceof RangeError || /out of memory/i.test(message)) {
      this.pressure = Math.min(2, (this.lease?.tier ?? this.pressure) + 1);
      this.reason = message || 'Memory pressure';
    }
    this.recoveryCount++;
    console.warn('[Rosse GPU]', `Recovery #${this.recoveryCount}: ${message}`);
    this.release();
    this.slowFrames = 0;
    if (++this.failures > 3) {
      this.phase = 'failed';
      this.status(`Graphics unavailable. ${message}`, () => {
        if (this.phase !== 'failed') return;
        this.fault = undefined;
        this.failures = 0;
        this.phase = 'reconnecting';
        this.status('Reconnecting…');
        if (!this.paused) void this.connect();
      });
    } else {
      this.phase = 'reconnecting';
      this.status('Graphics device lost — reconnecting…');
      this.timer = setTimeout(() => {
        this.timer = undefined;
        if (!this.paused) void this.connect();
      }, 250 * 2 ** (this.failures - 1));
    }
    this.onChange();
  }

  // GPU timings include time spent preparing an offscreen capture on the
  // main thread. A quality change here would destroy the pending map.
  beginReadback() {
    this.timingEpoch++;
    this.costs.length = 0;
    this.slowFrames = 0;
  }

  submitted(done: Promise<void>, cpuMs = 0, settling = false) {
    const lease = this.lease!;
    const start = performance.now();
    const cold = this.frames === 0;
    const epoch = this.timingEpoch;
    void done.then(async () => {
      lease.check();
      // Queue fences include all earlier submissions. Charge a shared stall
      // (e.g. cold pipeline compilation) only once across in-flight frames,
      // before waiting for validation scopes that may include later work.
      const end = performance.now();
      const elapsed = end - Math.max(start, this.lastCompletionMs);
      this.lastCompletionMs = end;
      await lease.settled();
      return elapsed;
    }).then(elapsed => {
      if (!lease.active) return;
      this.frames++;
      this.failures = 0;
      this.status('');
      // Capture still waits for the fence and validation, and handles real failures.
      if (cold || settling || this.captureMode || this.paused || epoch !== this.timingEpoch) return;
      this.sample(Math.max(cpuMs, elapsed));
      this.slowFrames = elapsed > 900 ? this.slowFrames + 1 : 0;
      if (this.slowFrames >= 2 && lease.tier < 2) lease.fail(new MemoryPressure('Slow graphics frames'));
    }, lease.fail);
  }

  inject(fault: Fault) {
    switch (fault) {
      case 'destroy': this.lease?.device.destroy(); return;
      case 'hdr': this.forceSdr = true; this.downgrade('Extended range unavailable — using SDR.'); this.onChange(); return;
      case 'heap': this.fail(new RangeError('Catalogue allocation failed')); return;
      case 'slow': if (!this.captureMode) this.fail(new MemoryPressure('Slow graphics frames')); return;
      case 'oom': case 'map':
        this.fail(new MemoryPressure({oom: 'GPU memory pressure', map: 'Readback mapping failed'}[fault]));
        return;
      default: this.fault = fault; this.fail('Graphics device lost');
    }
  }
}
