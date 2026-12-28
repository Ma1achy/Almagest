import { Lease } from './lease.gpu';
import { frameAction } from '../../core/frame-action';
import { broken, failed, succeeded, unhandled, type Result } from '../../core/result';
import { browserOf } from '../../core/browser';
import { heard } from '../../core/spawn';
import { sanitise } from './finite';
import { askDevice, takeDevice, mark } from './request.gpu';
import type { BodyScene } from '../worlds/scene';
import { GpuMemoryTracker } from './memory/tracker.gpu';
import { deviceSignature, easeUnsafe, forgetUnsafe, markUnsafe, safeArea, type Recovery } from './recovery';
import { LeftOut, Losses, type Part, type Sent, type Shown } from './losses';
import { carefulSubmits } from './memory/march';
import type { Things } from '../things';
import { Faults } from './faults';
import { deviceMemoryBudget } from './memory/budget';
import { type Status, type EngineState, type EngineNews, ENGINE_EVENT, type Phase, type Fault, MemoryPressure, DeviceLoss, Refused, GOOD_MS, BACK_MS, STEADY_MS } from './state';

export { devicePlan } from './memory/plan';

const outOfMemory = (error: unknown, message: string) => error instanceof MemoryPressure || /out of memory/i.test(message) ||
  (error instanceof RangeError && /memory pressure|allocation|array buffer|typed array length/i.test(message));

export { Lease } from './lease.gpu';

/** After a loss: a graphics process that has just died is given time to start. */
const LOSS_WAIT_MS = 3000;
const OUR_FAULT_MS = 10_000;
const ATTEMPTS = 3;
const ANSWER_MS = 15_000, GIVE_UP_MS = 60_000;

export class GpuContext {
  generation = 0;
  bodies: BodyScene | null = null;
  get things() {
    if (!this.population) broken('Supply the things of this session');
    return this.population;
  }
  universe: import('../../universe/sky').SkySource | null = null;
  /** Layers of the store of ground pages, 1 to 4, 66 MB each; read when the first ground comes. */
  landLayers?: number;
  onOpticsReady?: (behind?: boolean) => void;
  phase: Phase = 'starting';
  lease?: Lease;
  paused = false;
  forceSdr = false;
  compactSort = false;
  frames = 0;
  nonFiniteCount = 0;
  memory?: GpuMemoryTracker;
  adapter?: GPUAdapter;
  lastError = '';
  lastLoss = '';
  adapterGone = false;
  onAdapterGone?: (asked?: boolean) => boolean;
  onPressure?: () => string | null;
  onForget?: () => void;
  picture?: { show(cover?: boolean): void };
  onGood?: () => void;
  buildId = '';
  /** Pixels of the last display frame: the area an unexplained loss is charged to. */
  renderArea = 0;
  safeArea: number | null = null;
  probeArea = false;
  workerRestarts = 0;
  workerReason: string | null = null;
  readonly losses: Losses;
  shown: Shown = { scene: '', width: 0, height: 0, parts: [] };
  parts: ReadonlyMap<Part, string> = new Map();
  sent: Sent | null = null;
  readonly leftOut = new LeftOut(back => { this.losses.asked(back); this.onChange(); });
  readonly faults = new Faults();
  devices = 0; rebuilds = 0; reliefs = 0;
  engine: EngineNews = { state: 'starting', text: 'Starting.' };
  private signature = '';
  private leased = false;

  sanitise(values: Float32Array) {
    return sanitise(values, this.notice, this);
  }

  onChange = () => {};
  private recoveryCount = 0;
  private failures = 0;
  private pressure = 0;
  private lostLevels = 0;
  private risen = false; private stays = false;
  private readonly wake = frameAction();
  private readonly waiting = frameAction();
  private fault?: Fault;
  private reducedFeatures = false;
  private reason = '';
  private seen = new WeakSet<object>();
  private goodMs = 0; private steadyMs = 0; private goodAt = 0;
  private lossAt = -Infinity;

  constructor(
    private readonly build: (lease: Lease) => void | Promise<void>,
    private readonly discard: () => void,
    private readonly status: Status,
    readonly notice: (message: string) => void,
    private readonly recovery: Recovery,
    readonly captureMode = import.meta.env.VITE_ALMAGEST_CAPTURE === '1',
    readonly population?: Things,
  ) {
    this.losses = new Losses(recovery.store);
    this.leaveOut(this.losses.stillOut(recovery.unixMs()));
  }

  get short(): boolean { return this.pressure > this.lostLevels; }

  get telemetry() {
    return {
      captureMode: this.captureMode,
      gpuTier: this.lease?.tier ?? null,
      reducedFeatures: this.reducedFeatures,
      recoveryCount: this.recoveryCount,
    };
  }

  private tell(state: EngineState, text: string, act?: () => void, label = 'Retry', seconds?: number) {
    const was = this.engine;
    if (was.state !== state || was.text !== text || was.seconds !== seconds) {
      this.engine = { state, text, ...(act ? { act, label } : {}), ...(seconds === undefined ? {} : { seconds }) };
      this.send(this.engine);
    }
    if (act) this.status(text, act, label); else this.status(state === 'running' || this.phase === 'closed' && state === 'stopped' ? '' : text);
  }

  private send(detail: EngineNews) { if (typeof CustomEvent !== 'undefined') globalThis.dispatchEvent?.(new CustomEvent<EngineNews>(ENGINE_EVENT, { detail })); }

  downgrade(message: string) {
    console.warn('[Almagest GPU]', message);
    this.notice(message);
  }

  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) this.giveBack();
    this.goodAt = 0;
    if (!paused && this.phase === 'reconnecting' && !this.wake.pending) this.ask();
    this.onChange();
  }

  get smaller(): boolean { return this.pressure > 0 || this.safeArea !== null; }
  private get roomy(): boolean { return (this.memory?.liveBytes ?? 0) < .5 * this.mostBytes; }

  giveBack() {
    if (this.phase !== 'ready' || !this.lease || this.goodMs < BACK_MS || this.stays) return;
    if (this.short) { if (!this.roomy) return; this.lease.tier = --this.pressure; this.goodMs = 0; this.risen = true; this.onChange(); return; }
    if (!this.lostLevels && this.safeArea === null) return;
    if (this.lostLevels) { this.lostLevels--; this.lease.tier = --this.pressure; }
    if (this.lostLevels && this.safeArea !== null) this.safeArea = easeUnsafe(this.signature, this.safeArea, this.recovery.store, this.recovery.unixMs());
    else { forgetUnsafe(this.signature, this.recovery.store); this.safeArea = null; carefulSubmits(false); }
    this.goodMs = 0; this.risen = true;
    this.onChange();
  }
  fullAgain() {
    this.pressure = this.lostLevels = 0; if (this.lease) this.lease.tier = 0;
    forgetUnsafe(this.signature, this.recovery.store); this.safeArea = null; carefulSubmits(false);
    this.goodMs = 0; this.risen = true; this.stays = false; this.unsaid = '';
    this.onChange();
  }

  private release(device: boolean): GPUDevice | undefined {
    this.wake.cancel();
    this.waiting.cancel();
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


  async connect() {
    if (this.phase === 'closed' || this.lease) return;
    const generation = ++this.generation;
    this.phase = 'starting';
    const current = () => generation === this.generation;
    const startMs = this.recovery.nowMs();
    const patience = new Promise<void>(resolve => {
      this.waiting.at(startMs + ANSWER_MS, () => {
        if (!current() || this.lease) return;
        this.tell('starting', 'Waiting for the graphics device.');
        this.waiting.at(startMs + GIVE_UP_MS, () => {
          if (current() && !this.lease) this.tell('stopped', 'The browser does not answer the request for a graphics device.', () => this.reload(), 'Reload');
        });
        resolve();
      });
    });
    const run = this.acquire(current).then(lease => {
      if (current()) this.waiting.cancel();
      return lease && this.buildOn(lease);
    });
    await Promise.race([run, patience]);
  }

  askAgain(): boolean {
    if (this.phase !== 'failed' || this.lease) return false;
    this.again('Asking for a graphics device.');
    return true;
  }

  private again(text: string) {
    this.failures = 0;
    this.phase = 'reconnecting';
    const rest = this.losses.rest(this.recovery.unixMs());
    if (rest) return this.rest(this.recovery.nowMs() + rest);
    this.tell('recovering', text);
    if (!this.paused) this.ask();
  }

  private reload() { if (!this.onAdapterGone?.(true)) globalThis.location?.reload(); }

  private ask() {
    this.connect().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.faults.say(`Asking for the graphics device: ${error instanceof Error && error.stack || message}`);
      if (!this.lease && this.phase === 'starting') this.stop(`Graphics unavailable. ${message}`);
    });
  }

  private async acquire(current: () => boolean): Promise<Lease | undefined> {
    const request = this.fault === 'adapter' ? failed({ kind: 'no-adapter' }) :
      await (takeDevice() ?? askDevice(this.pressure, this.reducedFeatures));
    if (!current()) {
      if (request.ok) request.value.device.destroy();
      return;
    }
    this.waiting.cancel();
    if (!request.ok) {
      const fault = request.error;
      switch (fault.kind) {
        case 'no-adapter':
          if (this.fault !== 'adapter' && this.leased) {
            this.adapterGone = true;
            if (this.failures >= 2 && !this.browser.chromium && this.onAdapterGone?.()) {
              this.phase = 'closed';
              this.tell('recovering', 'Reloading the page to get the graphics device back.');
              return;
            }
          }
          this.unconnected('No graphics adapter available');
          return;
        case 'limit': this.stop(`Graphics limit ${fault.name} requires ${fault.required}, this device has ${fault.available}.`); return;
        case 'adapter': this.unconnected('Could not ask for a graphics adapter. ' + String(fault.cause)); return;
        case 'device':
          if (fault.features.length && /feature|timestamp|clock|float32-blendable/i.test(String(fault.cause))) this.reducedFeatures = true;
          this.unconnected('Could not open the graphics device. ' + String(fault.cause));
          return;
        default: return unhandled(fault);
      }
    }
    const { device, adapter } = request.value;
    if (this.fault === 'limits') { device.destroy(); this.stop('Graphics limit maxComputeWorkgroupStorageSize'); return; }
    this.devices++;
    this.memory = new GpuMemoryTracker(device);
    this.adapter = adapter;
    this.leased = true;
    this.adapterGone = false;
    const screen = globalThis.screen ?? {width: 0, height: 0};
    this.signature = deviceSignature(adapter.info, screen, globalThis.devicePixelRatio ?? 1);
    this.safeArea = safeArea(this.signature, this.recovery.store, this.recovery.unixMs(), this.recovery.tab);
    carefulSubmits(this.safeArea !== null);
    const mine = () => this.lease?.device === device;
    device.addEventListener('uncapturederror', event => {
      event.preventDefault();
      if (mine()) this.fail(event.error instanceof GPUOutOfMemoryError ? new MemoryPressure('GPU allocation') : new Refused('', event.error.message));
    });
    const lease = this.take(device);
    heard(device.lost.then(info => {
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
      if (this.fault === 'canvas') return this.unbuilt('Canvas configuration failed');
      if (this.fault === 'pipeline') return this.unbuilt('Pipeline rasterTiles failed');
      await this.build(lease);
      await lease.settled();
      if (this.lease !== lease) return;
      this.phase = 'ready';
      mark('built');
      if (this.reducedFeatures) this.downgrade('Optional GPU features disabled after device request failed.');
      if (this.smaller && !this.unsaid) this.unsaid = 'The picture is smaller after a graphics fault. Settings, Video: Try full size.';
      if (lease.tier) this.downgrade(`${this.reason || 'Graphics limits'} — reduced splat budget, tile cache and resolution (level ${lease.tier}).`);
      this.onChange();
    } catch (error) {
      if (this.lease === lease) this.fail(error);
    }
  }

  changePicture(): Result<void, { kind: 'not-ready'; phase: Phase }> {
    if (!this.lease || this.phase !== 'ready') return failed({ kind: 'not-ready', phase: this.phase });
    const device = this.release(false)!;
    this.phase = 'starting';
    this.faults.reset();
    this.onChange();
    heard(this.buildOn(this.take(device)), 'The picture could not be changed');
    return succeeded(undefined);
  }

  private rebuild(why: string) {
    this.picture?.show();
    const device = this.release(false)!;
    this.rebuilds++;
    this.faults.reset();
    this.phase = 'starting';
    this.tell('recovering', 'Setting the graphics up again.');
    console.warn('[Almagest GPU]', `Set up again on the same device: ${why}`);
    this.notice(`Set up again on the same device: ${why}`);
    const lease = this.take(device), wait = 250 * 2 ** Math.max(0, this.failures - 1);
    this.onChange();
    if (!this.failures) heard(this.buildOn(lease), 'Setting the graphics up ended in an error');
    else this.wake.at(this.recovery.nowMs() + wait, () => { if (this.lease === lease) heard(this.buildOn(lease), 'Setting the graphics up ended in an error'); });
  }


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
    const building = this.phase === 'starting', { where } = error;
    if (building) return this.faults.say(error.message);
    const again = this.faults.refuse(where, error.detail);
    if (/^(Display frame|Readback|pass ')/.test(where)) this.onForget?.();
    if (/^(Display frame|pass ')/.test(where)) this.picture?.show(true);
    this.sayStopped();
    if (again) this.onChange();
  }

  private sayStopped() {
    if (this.faults.stopped) this.tell('stopped', `This view cannot be drawn in full: ${this.faults.stopped.length > 300 ? `${this.faults.stopped.slice(0, 90)} ... ${this.faults.stopped.slice(-200)}` : this.faults.stopped}`, () => this.rebuild('asked for'), 'Try again');
  }

  noPicture(pass: string) { this.faults.blank(pass); this.picture?.show(true); this.sayStopped(); }

  private relieve(message: string) {
    const lease = this.lease!;
    lease.relief++;
    this.reliefs++;
    const gone = this.phase === 'ready' ? this.onPressure?.() : null;
    if (gone) {
      console.warn('[Almagest GPU]', `${message}. Freed: ${gone}.`);
      this.notice(`${message}. Freed: ${gone}.`);
      this.onChange();
      return;
    }
    if (this.risen && this.goodMs < GOOD_MS) this.stays = true;
    if (lease.tier >= 2) {
      this.unbuilt(message);
      return;
    }
    this.pressure = lease.tier + 1;
    this.reason = message || 'Memory pressure';
    this.rebuild(message);
  }

  private unbuilt(message: string) {
    if (++this.failures <= ATTEMPTS) return this.rebuild(message);
    this.stop(`Graphics unavailable. ${message}`);
  }

  private unconnected(message: string) {
    this.recoveryCount++;
    console.warn('[Almagest GPU]', `Recovery #${this.recoveryCount}: ${message}`);
    this.notice(`Recovery #${this.recoveryCount}: ${message}`);
    this.release(true);
    if (++this.failures > ATTEMPTS) {
      return this.adapterGone && !this.browser.chromium
        ? this.stop('The browser took the graphics device away and gives this page no new one. Reloading the page brings it back; the view is kept.', () => this.reload(), 'Reload')
        : this.stop(`Graphics unavailable. ${message}`);
    }
    this.reconnect();
  }

  private lost(loss: DeviceLoss) {
    this.lastLoss = loss.message;
    this.recoveryCount++;
    console.warn('[Almagest GPU]', `Recovery #${this.recoveryCount}: ${loss.message}`);
    this.notice(`Recovery #${this.recoveryCount}: ${loss.message}`);
    if (this.risen && this.goodMs < GOOD_MS && loss.reason !== 'destroyed') this.stays = true;
    const now = this.recovery.nowMs(), ours = now - this.faults.lastAt < OUR_FAULT_MS, { losses } = this;
    losses.keep({ ...this.shown, ...(this.paused ? { parts: [] } : {}), at: this.recovery.unixMs(), reason: loss.reason, message: loss.detail, build: this.buildId,
      tier: this.lease?.tier ?? 0, liveBytes: this.memory?.liveBytes ?? 0, sent: this.sent });
    if (loss.reason !== 'destroyed') this.leaveOut(losses.blamed());
    if (loss.reason !== 'destroyed' && !ours && !this.paused && this.renderArea > 0 && this.signature) {
      this.safeArea = markUnsafe(this.signature, this.renderArea, this.recovery.store, this.recovery.unixMs(), this.recovery.tab);
      if (this.pressure < 2) { this.pressure++; this.lostLevels++; }
      this.reason = loss.message;
    }
    if (now - this.lossAt >= GOOD_MS) this.failures = 0;
    this.lossAt = now;
    this.goodMs = this.steadyMs = 0;
    this.picture?.show();
    this.release(true);
    this.faults.reset();
    if (++this.failures > ATTEMPTS) return this.stop(`Graphics unavailable. ${loss.message}`);
    const rest = losses.rest(this.recovery.unixMs());
    if (rest) return this.rest(now + rest);
    this.reconnect(loss.reason === 'destroyed' ? undefined : LOSS_WAIT_MS);
  }

  private readonly browser = browserOf(globalThis.navigator?.userAgent ?? '');

  private leaveOut(parts: readonly Part[]) {
    const fresh = parts.filter(p => !this.leftOut.has(p)); if (!fresh.length) return;
    this.leftOut.leave(fresh, this.parts);
    this.unsaid = this.leftOut.line;
  }
  private unsaid = '';

  private rest(until: number) {
    this.phase = 'reconnecting';
    const left = until - this.recovery.nowMs();
    if (left <= 0) {
      this.tell('recovering', 'Asking for a graphics device.');
      if (!this.paused) this.ask();
      return;
    }
    const act = this.browser.webkit ? () => this.reload() : undefined;
    this.tell('recovering', 'The graphics card stopped twice in two minutes.', act, 'Reload', Math.ceil(left / 1000));
    this.wake.at(until - left + (left % 1000 || 1000), () => this.rest(until));
    this.onChange();
  }

  private reconnect(wait = 250 * 2 ** (this.failures - 1)) {
    this.phase = 'reconnecting';
    this.tell('recovering', 'The browser took the graphics device away. Asking for a new one.');
    this.wake.at(this.recovery.nowMs() + wait, () => { if (!this.paused) this.ask(); });
    this.onChange();
  }

  private stop(message: string, act?: () => void, label?: string) {
    const device = this.lease && this.release(false);
    this.phase = 'failed';
    this.tell('stopped', message, act ?? (() => {
      if (this.phase !== 'failed') return;
      this.fault = undefined;
      if (!device) return this.again('Asking for a graphics device.');
      this.failures = 0;
      this.phase = 'starting'; this.tell('recovering', 'Setting the graphics up again.'); heard(this.buildOn(this.take(device)), 'Setting the graphics up ended in an error');
    }), label);
    this.onChange();
  }

  submitted(done: Promise<void>, shown = true, whole = shown) {
    const lease = this.lease!, refusals = lease.refusals;
    void done.then(() => lease.settled()).then(() => {
      if (!lease.active || !shown) return;
      if (!this.frames++) mark('first picture');
      if (whole) mark('whole picture');
      if (lease.refusals !== refusals) return;
      this.faults.clean();
      if (!this.faults.stopped) this.tell('running', '');
      if (this.unsaid) { this.send({ ...this.engine, note: this.unsaid }); this.unsaid = ''; }
      this.onGood?.();
      this.good(whole);
    }, error => { if (lease.active) lease.fail(error); });
  }

  private watchMemory() {
    const held = this.memory?.liveBytes ?? 0;
    if (held <= this.mostBytes || this.lean) return;
    const gone = this.onPressure?.();
    if (!gone) { this.lean = true; return; }
    this.reliefs++;
    console.warn('[Almagest GPU]', `${Math.round(held / 1e6)} MB are held, more than the ${Math.round(this.mostBytes / 1e6)} MB meant for this machine. Freed: ${gone}.`);
    this.notice(`${Math.round(held / 1e6)} MB are held, more than the ${Math.round(this.mostBytes / 1e6)} MB meant for this machine. Freed: ${gone}.`);
    this.onChange();
  }
  mostBytes = .75 * deviceMemoryBudget().budgetBytes;
  private lean = false;

  private good(whole: boolean) {
    const now = this.recovery.nowMs(), ms = this.goodAt ? Math.min(1000, now - this.goodAt) : 0;
    this.watchMemory();
    this.goodMs += ms;
    if (whole) this.steadyMs += ms;
    if (this.steadyMs >= STEADY_MS) this.failures = 0;
    this.goodAt = now;
    this.giveBack();
  }

  inject(fault: Fault) {
    switch (fault) {
      case 'destroy': this.lease?.device.destroy(); return;
      case 'hdr': this.forceSdr = true; this.downgrade('Extended range unavailable — using SDR.'); this.onChange(); return;
      case 'heap': this.fail(new RangeError('Catalogue allocation failed')); return;
      case 'slow': return;
      case 'map': this.fail(new Error('Readback mapping failed')); return;
      case 'oom': this.fail(new MemoryPressure('GPU memory pressure')); return;
      case 'adapter': case 'canvas': case 'fallback': case 'limits': case 'pipeline': case 'unknown':
        this.fault = fault; this.fail(new DeviceLoss('destroyed', 'test')); return;
      default: return unhandled(fault);
    }
  }
}
