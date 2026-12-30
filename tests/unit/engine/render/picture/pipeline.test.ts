import { afterEach, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { PictureHosts } from '../../../../../src/engine/render/frame/picture-hosts';
import { Lease, type GpuContext } from '../../../../../src/engine/render/gpu/context.gpu';
import { MAX_TILES_PER_SLICE, type GpuCameraChain } from '../../../../../src/engine/render/picture/screen.gpu';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { simulated } from '../../../session/device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function simulatedCompute(stats = { lit: 120, totalSamples: 450, maxSamples: 9, refWm2Sr: 0.25 }) {
  const sim = simulated();
  const dispatches: { label: string; workgroups: [number, number, number] }[] = [];
  const computePipelines: string[] = [];
  let activePipe = '';
  const computePass = {
    setPipeline: vi.fn((pipe: { label: string }) => { activePipe = pipe.label; }),
    setBindGroup: vi.fn(),
    dispatchWorkgroups: vi.fn((x: number, y = 1, z = 1) => { dispatches.push({ label: activePipe, workgroups: [x, y, z] }); }),
    end: vi.fn(),
  };
  const beginComputePass = vi.fn(() => computePass);
  Object.assign(sim.encoder, { beginComputePass });
  const createComputePipelineAsync = vi.fn(async (desc: GPUComputePipelineDescriptor) => {
    const label = desc.label ?? desc.compute.entryPoint ?? 'compute';
    if (desc.layout === 'auto') throw new Error(label + ' guesses its layout: a stage that reads fewer buffers refuses the shared group');
    computePipelines.push(label);
    return { label, getBindGroupLayout: () => ({}) };
  });
  const baseBuffer = sim.buffers.getMockImplementation()!;
  sim.buffers.mockImplementation(desc => {
    const buf = baseBuffer(desc);
    if (desc.label === 'Light stats readback') {
      const data = new ArrayBuffer(16);
      const u32 = new Uint32Array(data);
      const f32 = new Float32Array(data);
      u32[0] = stats.lit;
      u32[1] = stats.totalSamples;
      u32[2] = stats.maxSamples;
      f32[3] = stats.refWm2Sr;
      buf.getMappedRange = () => data;
    }
    return buf;
  });
  Object.assign(sim.device, {
    createComputePipelineAsync,
    createBindGroupLayout: (desc: GPUBindGroupLayoutDescriptor) => desc,
    createPipelineLayout: (desc: GPUPipelineLayoutDescriptor) => desc,
  });
  vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 64 });
  return { ...sim, dispatches, computePipelines, beginComputePass, createComputePipelineAsync };
}

it('costs nothing in view bare and spreads GPU tiled work across frames in interstellar/light without partial display', async () => {
  const sim = simulatedCompute();
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const wake = vi.fn();
  host.onPicture = wake;
  const frames = flightFrames(1), camera = defaultCamera(320, 240), scene = new FlatScene();
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  scene.line(scene.space(frames.scene), [0, 0, 0], [1, 0, 0], 0xffffffff);
  const frame = { scene, camera, frames, reading, force: false };

  expect(host.prepare(frame)).toBe(true);
  host.draw(frame);
  expect(sim.createComputePipelineAsync).not.toHaveBeenCalled();
  expect(sim.beginComputePass).not.toHaveBeenCalled();
  expect(host.lightWaiting).toBe(false);
  expect(host.lightStats).toBeUndefined();

  host.lightMode = 'light';
  expect(host.prepare(frame)).toBe(true);
  expect(host.lightWaiting).toBe(true);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(5));
  await new Promise(resolve => setTimeout(resolve, 0));

  const totalTiles = Math.ceil(320 / 16) * Math.ceil(240 / 16);
  const expectedFrames = Math.ceil(totalTiles / MAX_TILES_PER_SLICE);
  let framesRun = 0;
  while (framesRun < expectedFrames) {
    sim.draw.mockClear();
    expect(host.prepare(frame)).toBe(true);
    host.draw(frame);
    framesRun++;
    if (framesRun < expectedFrames) {
      expect(host.lightWaiting).toBe(true);
      expect(sim.dispatches.some(d => d.label === 'Develop light screen')).toBe(false);
    }
  }
  expect(host.lightWaiting).toBe(false);
  expect(sim.dispatches.filter(d => d.label === 'Compose light tiles')).toHaveLength(expectedFrames);
  expect(sim.dispatches.filter(d => d.label === 'Develop light screen')).toHaveLength(1);
  expect(host.lightStats!.lightPixels).toBe(320 * 240);
  expect(host.lightStats!.lightTiles).toBe(totalTiles);
  expect(host.lightStats!.lightPasses).toBe(expectedFrames);
  await vi.waitFor(() => expect(host.lightStats!.raySamples).toBe(450));
  expect(host.lightStats!.maxRaySamples).toBe(9);
  expect(host.lightStats!.referenceWm2Sr).toBeCloseTo(0.25, 6);

  sim.dispatches.length = 0;
  expect(host.prepare(frame)).toBe(false);

  host.lightMode = 'samples';
  expect(host.prepare(frame)).toBe(true);
  host.draw(frame);
  expect(sim.dispatches.filter(d => d.label === 'Compose light tiles')).toHaveLength(0);
  expect(sim.dispatches.filter(d => d.label === 'Develop light screen')).toHaveLength(1);

  sim.dispatches.length = 0;
  host.lightMode = undefined;
  expect(host.prepare(frame)).toBe(true);
  host.draw(frame);
  expect(sim.dispatches).toHaveLength(0);
  expect(host.lightWaiting).toBe(false);
  host.destroy();
});

it('plugs a custom typed GPU camera chain in order and reports stage refusals without throwing', async () => {
  const sim = simulatedCompute();
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const frames = flightFrames(1), camera = defaultCamera(32, 32), scene = new FlatScene();
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, scene);
  const frame = { scene, camera, frames, reading, force: false };
  const log: string[] = [];
  const customBuf = sim.device.createBuffer({ label: 'Custom looked screen', size: 4 * (1 + 32 * 32), usage: 1 });
  const customMeter = sim.device.createBuffer({ label: 'Custom meter', size: 260 * 4, usage: 5 });

  const customChain: GpuCameraChain<string, string, string> = {
    optics(target) { log.push(`optics:${target.width}x${target.height}`); return succeeded('opt'); },
    sensor(opt, step) { log.push(`sensor:${opt}:${step.mode}`); return succeeded('sig'); },
    film(sig, step) { log.push(`film:${sig}:${step.film.grey}`); return succeeded('dev'); },
    look(dev) { log.push(`look:${dev}`); return succeeded({ width: 32, height: 32, buffer: customBuf, meter: customMeter }); },
  };
  host.setCameraChain(customChain);
  host.lightMode = 'light';
  host.prepare(frame);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(5));
  await new Promise(resolve => setTimeout(resolve, 0));

  expect(host.prepare(frame)).toBe(true);
  host.draw(frame);
  expect(log).toEqual(['optics:32x32', 'sensor:opt:light', 'film:sig:0.18', 'look:dev']);
  expect(reading.faults).toEqual([]);

  host.setCameraChain({
    ...customChain,
    film: () => failed({ kind: 'part-not-in-yet', what: 'film stock' }),
  });
  expect(host.prepare(frame)).toBe(true);
  host.draw(frame);
  expect(reading.faults.some(msg => msg.includes('film stock'))).toBe(true);
  host.destroy();
});

it('reports device storage limit failures and wires pictureBands through BareRenderer', async () => {
  const sim = simulatedCompute();
  const lease = new Lease(sim.device, 0, vi.fn());
  const gpu = { lease, submitted: vi.fn(), onOpticsReady: vi.fn() } as unknown as GpuContext;
  const pictures = new PictureHosts({ font: {}, worker: () => new Worker('test'), learn: vi.fn() });
  expect((await pictures.open(lease, gpu, sim.canvas)).ok).toBe(true);
  const frames = flightFrames(1);
  const state = {
    address: frames.scene.id,
    camera: defaultCamera(64, 64),
    clock: { now: 0n },
    debug: { ...DEBUG, system: 'interstellar/light' },
    obs: { universeSeed: 7 },
    flightFrames: () => frames,
  };
  pictures.flat!.render(state, false, 1);
  expect(sim.sent).toHaveLength(1);
  expect(sim.sent[0]!.picture).toBe(true);
  expect(sim.sent[0]!.litStars).toBe(true);
  expect(sim.sent[0]!.pictureBands).toBeDefined();
  expect(sim.sent[0]!.seed).toBe(7);

  const host = pictures.flat!.host;
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera: state.camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, pictures.flat!.scene);
  const frame = { scene: pictures.flat!.scene, camera: state.camera, frames, reading, force: true };
  host.prepare(frame);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(5));
  await new Promise(resolve => setTimeout(resolve, 0));

  Object.assign(sim.device.limits, { maxStorageBufferBindingSize: 1024 });
  host.prepare(frame);
  expect(reading.faults.some(msg => msg.includes('storage limit'))).toBe(true);
  pictures.destroy();
});
