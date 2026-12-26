import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {GpuContext, Lease, MemoryPressure, devicePlan, viewport} from '../../src/engine/gpu/context';
import {sanitise, sanitiseSplats} from '../../src/engine/gpu/finite';
import {loadDisplayLut} from '../../src/engine/gpu/display';
import {RendererOwner} from '../../src/engine/renderer-owner';
import type {RenderResources} from '../../src/engine/renderer';
import {defaultSessionState} from '../../src/session/renderer-session';
import {Prefetch} from '../../src/engine/prefetch';
import {readLink} from '../../src/ui/history';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return {promise, resolve};
}

function fakeAdapter() {
  const lost = deferred<GPUDeviceLostInfo>();
  const device = {
    lost: lost.promise, addEventListener: vi.fn(), destroy: vi.fn(() => lost.resolve({reason: 'destroyed'} as GPUDeviceLostInfo)),
    pushErrorScope: vi.fn(), popErrorScope: vi.fn().mockResolvedValue(null),
  };
  const adapter = {
    requestDevice: vi.fn().mockResolvedValue(device),
    features: new Set(['timestamp-query']),
    limits: {maxTextureDimension2D: 8192, maxBufferSize: 256 << 20, maxStorageBufferBindingSize: 128 << 20},
  };
  Object.assign(device, {limits: adapter.limits});
  return {adapter, device, lost};
}

function harness() {
  const adapters: ReturnType<typeof fakeAdapter>[] = [];
  const requestAdapter = vi.fn(async () => {
    const next = fakeAdapter();
    adapters.push(next);
    return next.adapter;
  });
  vi.stubGlobal('navigator', {gpu: {requestAdapter}});
  const build = vi.fn(), discard = vi.fn(), status = vi.fn(), notice = vi.fn();
  const owner = new GpuContext(build, discard, status, notice);
  return {owner, build, discard, status, notice, adapters, requestAdapter};
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('waits for display LUTs and discards a late download after device loss', async () => {
  const {owner, adapters, build} = harness();
  const bytes = deferred<ArrayBuffer>();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok: true, arrayBuffer: () => bytes.promise}));
  build.mockImplementationOnce(async (lease: Lease) => {
    await loadDisplayLut(lease.device, 'display-p3', lease);
  });
  const connecting = owner.connect();
  await vi.advanceTimersByTimeAsync(1);
  expect(owner.phase).toBe('starting');
  const old = adapters[0]!.device;
  expect(old.pushErrorScope).not.toHaveBeenCalled();
  old.destroy();
  await vi.advanceTimersByTimeAsync(5000);
  expect(owner.phase).toBe('ready');
  const replacement = owner.lease;
  bytes.resolve(new ArrayBuffer(0));
  await connecting;
  expect(old.pushErrorScope).not.toHaveBeenCalled();
  expect(owner.lease).toBe(replacement);
  expect(owner.phase).toBe('ready');
  owner.close();
});

it('invalidates immediately, pauses backoff and ignores stale work and intentional destruction', async () => {
  const {owner, adapters, discard} = harness();
  await owner.connect();
  const old = owner.lease!;
  const work = deferred<void>();
  owner.submitted(work.promise);
  owner.setPaused(true);
  adapters[0]!.lost.resolve({reason:'unknown'} as GPUDeviceLostInfo);
  await vi.advanceTimersByTimeAsync(5000);
  expect(old.active).toBe(false);
  expect(discard).toHaveBeenCalledOnce();
  expect(adapters).toHaveLength(1);
  owner.setPaused(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(owner.phase).toBe('ready');
  expect(adapters).toHaveLength(2);
  work.resolve();
  old.fail(Error('stale'));
  await vi.advanceTimersByTimeAsync(1);
  expect(owner.frames).toBe(0);
  owner.close();
  await vi.runAllTimersAsync();
  expect(owner.phase).toBe('closed');
  expect(adapters).toHaveLength(2);
  for (const {adapter,device} of adapters) {
    expect(adapter.requestDevice).toHaveBeenCalledOnce();
    expect(device.destroy).toHaveBeenCalledOnce();
  }
});

it('backs off a missing adapter and allows manual retry', async () => {
  const {owner, requestAdapter, status} = harness();
  const acquire = requestAdapter.getMockImplementation()!;
  requestAdapter.mockResolvedValue(null!);
  await owner.connect();
  await vi.advanceTimersByTimeAsync(1749);
  expect(requestAdapter).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  expect(owner.phase).toBe('failed');
  requestAdapter.mockImplementation(acquire);
  status.mock.calls.at(-1)![1]();
  await vi.runAllTimersAsync();
  expect(owner.phase).toBe('ready');
});

it('selects compatible features and limits and caps canvas allocations', () => {
  const {adapter} = fakeAdapter();
  const a = adapter as unknown as GPUAdapter;
  expect(devicePlan(a, 0).descriptor.requiredFeatures).toEqual(['timestamp-query']);
  // A lower level keeps the clock and gives up the rest; a device without a clock is asked for none.
  const all = { ...a, features: new Set(['timestamp-query', 'float32-blendable']) } as unknown as GPUAdapter, none = { ...a, features: new Set() } as unknown as GPUAdapter;
  expect([0, 1, 2].map(t => devicePlan(all, t).descriptor.requiredFeatures)).toEqual([['timestamp-query', 'float32-blendable'], ['timestamp-query'], ['timestamp-query']]);
  expect(devicePlan(none, 1).descriptor.requiredFeatures).toEqual([]);
  Object.assign(adapter, {isFallbackAdapter:true});
  expect(devicePlan(a, 0).tier).toBe(0);
  Object.assign(adapter.limits,{maxStorageBufferBindingSize: 48 << 20});
  expect(devicePlan(a, 0).descriptor.requiredLimits.maxStorageBufferBindingSize).toBe(48 << 20);
  const {width,height} = viewport(20000, 14000, a.limits, 2);
  expect(width * height * 16).toBeLessThan(48 << 20);
  Object.assign(adapter.limits, {maxStorageBuffersPerShaderStage: 7});
  expect(() => devicePlan(a, 0)).toThrow('maxStorageBuffersPerShaderStage');
});

it('attributes validation and OOM to their pipeline and balances scopes on throws', async () => {
  const {device} = fakeAdapter();
  const fail = vi.fn();
  const lease = new Lease(device as unknown as GPUDevice, 0, fail);
  device.popErrorScope.mockResolvedValueOnce({message:'Metal'});
  lease.scope('Pipeline raster', () => {});
  await vi.runAllTimersAsync();
  expect(fail.mock.calls[0]![0].message).toContain('Pipeline raster');
  device.popErrorScope.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({});
  expect(() => lease.scope('Texture', () => {throw Error('rejected');})).toThrow('Texture');
  await vi.runAllTimersAsync();
  expect(fail.mock.calls[1]![0]).toBeInstanceOf(MemoryPressure);
  expect(device.popErrorScope).toHaveBeenCalledTimes(6);
});

it('destroys failed maps and ignores a stale map rejection', async () => {
  vi.stubGlobal('GPUMapMode', {READ:1});
  const fail = vi.fn();
  const lease = new Lease({} as GPUDevice, 0, fail);
  const buffer = {mapAsync: vi.fn().mockRejectedValue(Error('map')), destroy: vi.fn()};
  for (const active of [true,false]) {
    lease.active = active;
    await expect(lease.map(buffer as unknown as GPUBuffer)).rejects.toThrow('map');
    await vi.advanceTimersByTimeAsync(51);
  }
  expect(buffer.destroy).toHaveBeenCalledTimes(2);
  expect(fail).toHaveBeenCalledOnce();
});

it.each(['heap','oom'] as const)('reduces quality after %s pressure, on the same device', async kind => {
  const {owner,notice,adapters} = harness();
  await owner.connect();
  owner.inject(kind);
  await vi.runAllTimersAsync();
  expect(owner.telemetry).toMatchObject({gpuTier: 1, recoveryCount: 0});
  expect(adapters).toHaveLength(1);
  expect(adapters[0]!.device.destroy).not.toHaveBeenCalled();
  expect(console.warn).toHaveBeenCalledWith('[Almagest GPU]', expect.stringContaining('level 1'));
  expect(notice).toHaveBeenCalledWith(expect.stringContaining('reduced splat budget'));
});

it('replays a timed-out cell request once and falls back after worker error', async () => {
  const workers: Worker[] = [];
  vi.stubGlobal('Worker', class {
    constructor() { workers.push(this as unknown as Worker); }
    postMessage = vi.fn();
    terminate = vi.fn();
  });
  const notice = vi.fn();
  const restarts: string[] = [];
  const worker = new Prefetch(vi.fn(), notice, reason => restarts.push(reason));
  worker.post({type:'prefetch', modelKey:'scene', poses:[]});
  await vi.advanceTimersByTimeAsync(10000);
  expect(workers[1]?.postMessage).toHaveBeenCalledOnce();
  workers[1]!.onerror!(new Event('error') as ErrorEvent);
  expect(worker.available).toBe(false);
  expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('main thread'));
  // Each restart is reported (benchmark device events).
  expect(restarts).toEqual(['no answer within 10 s', 'worker error']);
  expect(worker.restarts).toBe(2);
});

it('keeps the catalogue out of a restarted worker under memory pressure', async () => {
  const workers: Worker[] = [];
  vi.stubGlobal('Worker', class {
    constructor() { workers.push(this as unknown as Worker); }
    postMessage = vi.fn();
    terminate = vi.fn();
  });
  const worker = new Prefetch(vi.fn(), vi.fn(), () => {}, () => true);
  const data = {splats: new Float32Array(16), count: 1, structureCtx: {params: {}}} as never;
  worker.post({type:'stellarData', modelKey:'scene', data});
  worker.post({type:'stellarCones', modelKey:'scene', camera: {} as never, reserved: 0});
  await vi.advanceTimersByTimeAsync(10000);
  expect(vi.mocked(workers[1]!.postMessage).mock.calls.map(([m]) => (m as {type: string}).type)).toEqual(['stellarCones']);
});

it('replays resident stellar packets before the pending cone request', async () => {
  const workers: Worker[] = [];
  vi.stubGlobal('Worker', class {
    constructor() { workers.push(this as unknown as Worker); }
    postMessage = vi.fn();
    terminate = vi.fn();
  });
  const worker = new Prefetch(vi.fn(), vi.fn());
  const data = {splats: new Float32Array(16), count: 1, structureCtx: {params: {}}} as never;
  worker.post({type:'stellarData', modelKey:'scene', data});
  worker.post({type:'stellarCones', modelKey:'scene', camera: {} as never, reserved: 0});
  await vi.advanceTimersByTimeAsync(10000);
  expect(vi.mocked(workers[1]!.postMessage).mock.calls.map(([m]) => (m as {type: string}).type))
    .toEqual(['stellarData', 'stellarCones']);
});

it('isolates non-finite samples and reports corrupt links', () => {
  const notice = vi.fn();
  expect([...sanitise(Float32Array.of(1, NaN, Infinity, -Infinity, -1), notice)]).toEqual([1,0,0,0,-1]);
  expect(readLink('#state=bad', notice)).toBeNull();
  expect(notice).toHaveBeenCalledTimes(2);
});

it('asks once and takes a device that comes late, while boot goes on after 15 s', async () => {
  const {owner,requestAdapter} = harness();
  const first = fakeAdapter();
  const late = deferred<typeof first.device>();
  first.adapter.requestDevice.mockReturnValue(late.promise);
  requestAdapter.mockResolvedValueOnce(first.adapter);
  const connecting = owner.connect();
  await vi.advanceTimersByTimeAsync(15001);
  await connecting;
  expect(owner.engine).toMatchObject({state: 'starting', text: expect.stringContaining('Waiting')});
  await vi.advanceTimersByTimeAsync(5000);
  expect(requestAdapter).toHaveBeenCalledOnce();
  late.resolve(first.device);
  await vi.advanceTimersByTimeAsync(1);
  expect(first.device.destroy).not.toHaveBeenCalled();
  expect(owner.lease!.device).toBe(first.device);
  expect(owner.phase).toBe('ready');
});

it('counts a shared queue stall only once so a cold start cannot downgrade the capture catalogue', async () => {
  const {owner} = harness();
  await owner.connect();
  const lease = owner.lease;
  const first = deferred<void>(), second = deferred<void>();
  owner.submitted(first.promise);
  await vi.advanceTimersByTimeAsync(16);
  owner.submitted(second.promise);
  await vi.advanceTimersByTimeAsync(1000);
  first.resolve();
  await vi.advanceTimersByTimeAsync(20);
  second.resolve();
  await vi.advanceTimersByTimeAsync(300);
  expect(owner.frames).toBe(2);
  expect(owner.lease).toBe(lease);
});

it('preserves full quality across sleeping and repeated slow foreground frames', async () => {
  const {owner} = harness();
  await owner.connect();
  for (const sleep of [true, false, false]) {
    expect(owner.lease!.tier).toBe(0);
    const work = deferred<void>();
    owner.submitted(work.promise);
    owner.setPaused(sleep);
    await vi.advanceTimersByTimeAsync(1000);
    owner.setPaused(false);
    work.resolve();
    await vi.advanceTimersByTimeAsync(1);
  }
  await vi.advanceTimersByTimeAsync(250);
  expect(owner.lease!.tier).toBe(0);
});

it('selects a smaller sort variant and SDR after pipeline faults', async () => {
  const {owner} = harness();
  await owner.connect();
  owner.fail(Error('Pipeline sortTilesPipe failed'));
  await vi.advanceTimersByTimeAsync(250);
  expect(owner.compactSort).toBe(true);
  owner.fail(Error('HDR canvas failed'));
  await vi.advanceTimersByTimeAsync(500);
  expect(owner.forceSdr).toBe(true);
  expect(owner.phase).toBe('ready');
});

it('preserves packed integer fields when suppressing a non-finite splat', () => {
  const record = new Float32Array(16);
  const words = new Uint32Array(record.buffer);
  for (const i of [3,13,14,15]) words[i] = 0xffffffff;
  const notice = vi.fn();
  sanitiseSplats(record, 1, notice);
  expect(notice).not.toHaveBeenCalled();
  record[0] = Infinity;
  sanitiseSplats(record, 1, notice);
  expect(notice).toHaveBeenCalledOnce();
  expect(record[0]).toBe(0);
  expect(words[15]).toBe(0xffffffff);
});

it('waits for consecutive slow capture frames but reports real device loss across recovery', async () => {
  vi.stubEnv('VITE_ALMAGEST_CAPTURE', '1');
  expect(defaultSessionState(512, 512, 'spiral').obs.freezeDetectorNoise).toBe(true);
  const {owner, adapters} = harness();
  await owner.connect();
  const lease = owner.lease;
  for (let i = 0; i < 3; i++) {
    const work = deferred<void>();
    owner.submitted(work.promise);
    await vi.advanceTimersByTimeAsync(2000);
    expect(owner.frames).toBe(i);
    work.resolve();
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(owner.frames).toBe(3);
  expect(owner.lease).toBe(lease);
  expect(owner.telemetry).toEqual({captureMode: true, gpuTier: 0, reducedFeatures: false, recoveryCount: 0});
  expect(console.warn).not.toHaveBeenCalled();
  adapters[0]!.lost.resolve({reason: 'unknown'} as GPUDeviceLostInfo);
  await vi.advanceTimersByTimeAsync(3001);
  expect(owner.phase).toBe('ready');
  owner.submitted(Promise.resolve());
  await vi.advanceTimersByTimeAsync(1);
  // Nothing was drawn yet (no render area): the quality tier stays.
  expect(owner.telemetry).toMatchObject({gpuTier: 0, recoveryCount: 1});
  expect(console.warn).toHaveBeenCalledWith('[Almagest GPU]', expect.stringContaining('Graphics device lost (unknown)'));
});

it('asks for the clock again after a loss, and does without where that is refused', async () => {
  const {owner, adapters, requestAdapter} = harness(); await owner.connect(); owner.renderArea = 1920 * 1080;
  const refusing = fakeAdapter(); refusing.adapter.requestDevice.mockRejectedValueOnce(Error('no clock')); requestAdapter.mockResolvedValueOnce(refusing.adapter);
  adapters[0]!.lost.resolve({reason: 'unknown', message: ''} as GPUDeviceLostInfo); await vi.advanceTimersByTimeAsync(5000);
  expect(owner.phase).toBe('ready'); expect(refusing.adapter.requestDevice.mock.calls[0]![0].requiredFeatures).toEqual(['timestamp-query']);
  expect(owner.telemetry).toMatchObject({gpuTier: 1, reducedFeatures: true}); expect(adapters.at(-1)!.adapter.requestDevice.mock.calls[0]![0].requiredFeatures).toEqual([]);
});

it('reports a feature retry even when the replacement still has tier zero', async () => {
  const {owner, requestAdapter} = harness();
  const first = fakeAdapter();
  first.adapter.requestDevice.mockRejectedValueOnce(Error('unsupported features'));
  requestAdapter.mockResolvedValueOnce(first.adapter);
  await owner.connect();
  await vi.runAllTimersAsync();
  expect(owner.telemetry).toMatchObject({gpuTier: 0, reducedFeatures: true, recoveryCount: 1});
});

it('reports the catalogue sent to readback and warns about caps even at tier zero', async () => {
  harness();
  const read = vi.fn();
  class Resources {
    static createHierarchy() { return {}; }
    build() {}
    dispose() {}
    renderSceneLinearReadback = read;
  }
  const renderer = new RendererOwner({} as HTMLCanvasElement, Resources as unknown as typeof RenderResources);
  vi.spyOn(renderer.gpu, 'notice').mockImplementation(() => {});
  await renderer.init();
  const {params, camera, obs} = defaultSessionState(640, 480, 'spiral');
  params.nStellar = 220000;
  await renderer.renderSceneLinearReadback(params, camera, obs);
  expect(renderer.telemetry).toMatchObject({
    gpuTier: 0, requestedStars: 220000, actualStars: 200000, catalogueReduced: true,
  });
  expect(read.mock.calls[0]![0].nStellar).toBe(200000);
  expect(console.warn).toHaveBeenCalledWith('[Almagest GPU]', expect.stringContaining('220000 → 200000'));
  await renderer.renderSceneLinearReadback({...params, nStellar: 8400}, camera, obs);
  expect(renderer.telemetry).toMatchObject({requestedStars: 8400, actualStars: 8400, catalogueReduced: false});
});

it.each([false,true])('responds to sustained batched fences without losing the device (capture=%s)', async capture => {
  vi.stubEnv('VITE_ALMAGEST_CAPTURE', capture ? '1' : '0');
  const {owner} = harness();
  await owner.connect();
  const lease = owner.lease;
  owner.submitted(Promise.resolve());
  await vi.advanceTimersByTimeAsync(1);
  for (let i = 0; i < 4; i++) {
    const pair = deferred<void>();
    owner.submitted(pair.promise);
    owner.submitted(pair.promise);
    await vi.advanceTimersByTimeAsync(74);
    pair.resolve();
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(owner.telemetry).toMatchObject({gpuTier: 0, reducedFeatures: false, recoveryCount: 0});
  expect(owner.lease).toBe(lease);
  for (let i = 0; i < 96; i++) {
    owner.submitted(Promise.resolve());
    await vi.advanceTimersByTimeAsync(1);
  }
  expect(owner.telemetry).toMatchObject({gpuTier: 0, reducedFeatures: false, recoveryCount: 0});
  owner.close();
});

it('ignores slow-frame fault injection and keeps everything after a failed map', async () => {
  const {owner} = harness();
  await owner.connect();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const {lease} = owner;
  owner.inject('slow');
  expect(owner.telemetry.recoveryCount).toBe(0);
  owner.inject('map');
  await vi.runAllTimersAsync();
  expect(owner.telemetry).toMatchObject({gpuTier: 0, reducedFeatures: false, recoveryCount: 0});
  expect(owner.lease).toBe(lease);
  owner.close();
});

it('keeps full viewport, tier and catalogue while scrubbing through slow frames', async () => {
  vi.stubGlobal('document', {getElementById: () => null});
  harness();
  const render = vi.fn((..._: Parameters<RenderResources['render']>) => ({held: false}));
  class Resources {
    static createHierarchy() { return {}; }
    build() {}
    dispose() {}
    forget() {}
    render = render;
  }
  const owner = new RendererOwner({} as HTMLCanvasElement, Resources as unknown as typeof RenderResources);
  await owner.init();
  const {params, camera, obs} = defaultSessionState(1920, 1080, 'spiral');
  const lease = owner.gpu.lease;
  for (const zoom of [1, .5, .25, .125, .25, .5, .75, 1, 1, 1]) {
    camera.zoom = zoom;
    owner.render(params, camera, obs, false, false, true);
    const [actual, view] = render.mock.calls.at(-1)!;
    expect(actual).toEqual(params);
    expect(view).toEqual(camera);
    const fence = deferred<void>();
    owner.gpu.submitted(fence.promise);
    await vi.advanceTimersByTimeAsync(1100);
    fence.resolve();
    await vi.advanceTimersByTimeAsync(1);
    expect(owner.gpu.lease).toBe(lease);
    expect(owner.telemetry).toMatchObject({
      renderScale: 1, gpuTier: 0, recoveryCount: 0, reducedFeatures: false, catalogueReduced: false,
    });
  }
  owner.gpu.close();
});

it('counts invalid samples before replacement across readbacks',()=>{
  const {owner}=harness();
  owner.sanitise(Float32Array.of(1,NaN,Infinity));
  owner.sanitise(Float32Array.of(-Infinity,0));
  expect(owner.nonFiniteCount).toBe(3);
});

it('hears an error of its own while it asks for a device again, and does not wait for ever', async () => {
  const {owner, requestAdapter} = harness();
  requestAdapter.mockResolvedValue(null as never);
  for (let i = 0; i < 12 && owner.phase !== 'failed'; i++) { if (i === 0) await owner.connect(); await vi.advanceTimersByTimeAsync(10_000); }
  expect(owner.phase).toBe('failed');
  // A listener of ours throws once, in the middle of the next attempt.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const asked = requestAdapter.mock.calls.length;
  const real = (owner as unknown as {unconnected(m: string): void}).unconnected.bind(owner);
  let thrown = false;
  (owner as unknown as {unconnected(m: string): void}).unconnected = m => { if (!thrown) { thrown = true; throw new Error('a listener of ours'); } real(m); };
  expect(owner.askAgain()).toBe(true);
  await vi.advanceTimersByTimeAsync(10);
  expect(requestAdapter.mock.calls.length).toBe(asked + 1);
  expect(thrown).toBe(true);
  expect(owner.phase).toBe('failed');
  expect(owner.faults.log.join()).toContain('a listener of ours');
  owner.close();
});
