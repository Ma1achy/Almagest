import { LOOK_COMPUTE_PIPELINES } from '../../../../../src/engine/render/camera/developed/chain.gpu';
import { Collector } from '../../../../../src/engine/render/picture/collect';
import * as galaxies from '../../../../../src/engine/render/picture/galaxy';
import type { CustomVolumeGiver } from '../../../../../src/engine/render/picture/contract';
import { GALAXY_HOOK } from '../../../../../src/engine/render/volume/galaxies/part';
import { KEPT_SKY_HOOK } from '../../../../../src/engine/render/volume/kept-sky/part';
import { NO_FINER, type FinerRooms } from '../../../../../src/engine/render/volume/kept-sky/volume';
import type { SkyWay } from '../../../../../src/engine/render/volume/kept-sky/passage';
import { childFrame, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { Hosts, type FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { afterEach, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { PictureHosts } from '../../../../../src/engine/render/frame/picture-hosts';
import { Lease, type GpuContext } from '../../../../../src/engine/render/gpu/context.gpu';
import { LIGHT_COMPUTE_PIPELINES, MAX_TILES_PER_SLICE, type GpuCameraChain } from '../../../../../src/engine/render/picture/screen.gpu';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';

// source: OURS, the programs of the picture are loaded and opened in the background, a second or more beside other tests
const OPENS_MS = 60_000;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function simulatedCompute(stats = { lit: 120, totalSamples: 450, maxSamples: 9, refWm2Sr: 0.25 }) {
  return strictGpuDevice({ stats });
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
  host.lightExact = true;
  expect(host.prepare(frame)).toBe(true);
  expect(host.lightWaiting).toBe(true);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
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
  const allocated = sim.buffers.mock.calls.map(([buffer]) => [buffer.label, buffer.size]);
  expect(allocated.filter(([label]) => label === 'Light history')).toEqual([['Light history', 320 * 240 * 32]]);
  expect(allocated.filter(([label]) => label === 'Resolved light')).toEqual([['Resolved light', 320 * 240 * 48]]);
  expect(allocated.some(([label]) => String(label).startsWith('History radiance'))).toBe(false);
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
  const customBuf = sim.device.createBuffer({ label: 'Custom looked screen', size: 4 * (1 + 32 * 32), usage: GPUBufferUsage.STORAGE });
  const customMeter = sim.device.createBuffer({ label: 'Custom meter', size: 260 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });

  const customChain: GpuCameraChain<string, string, string> = {
    optics(target) { log.push(`optics:${target.width}x${target.height}`); return succeeded('opt'); },
    sensor(opt, step) { log.push(`sensor:${opt}:${step.mode}`); return succeeded('sig'); },
    film(sig, step) { log.push(`film:${sig}:${step.film.grey}`); return succeeded('dev'); },
    look(dev) { log.push(`look:${dev}`); return succeeded({ width: 32, height: 32, buffer: customBuf, meter: customMeter }); },
  };
  host.setCameraChain(customChain);
  host.lightMode = 'light';
  host.prepare(frame);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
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
  const pictures = new PictureHosts({ worker: () => new Worker('test'), learn: vi.fn() });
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
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES + LOOK_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));

  Object.assign(sim.device.limits, { maxStorageBufferBindingSize: 1024 });
  host.prepare(frame);
  expect(reading.faults.some(msg => msg.includes('storage limit'))).toBe(true);
  pictures.destroy();
});

it('keeps the same integrated channels for a picture until its bands change', () => {
  const collector = new Collector(), hosts = new Hosts<FlatFrame>();
  const frame = { frames: flightFrames(1), camera: defaultCamera(4, 4), scene: new FlatScene(), force: false };
  const read = () => valueOf(collector.collectMatter(frame, hosts)).channels;
  const first = read();
  expect(read()).toBe(first);
  collector.light.bands = { ...collector.light.bands, z: 0.2 };
  const changed = read();
  expect(changed).not.toBe(first);
  expect(changed.bands.z).toBe(0.2);
  expect(read()).toBe(changed);
});

it('lays no galaxy while the sky of a system is dark, and keeps the one that stood for an eye that flew in', () => {
  const galaxy = childFrame(universeFrame(), { id: 'g', kind: 'galaxy', unitPc: 1e3 }), system = childFrame(galaxy, { id: 's', kind: 'system', unitPc: 1e-5, offset: [8, 0, 0] });
  const camera = { ...defaultCamera(4, 4), place: { at: positionAt(system, [1, 0, 0]), flyPos: [1, 0, 0] as Vector3 } };
  const giver: CustomVolumeGiver = { kind: 'custom-volume', address: 'g', frame: 0, least: [-1, -1, -1], edge: 2, unitM: 1, hookId: GALAXY_HOOK, params: [0, 0, 0, 0] };
  const laid = (way: SkyWay, skyFiner: FinerRooms = NO_FINER) => {
    const collector = new Collector(), hosts = new Hosts<FlatFrame>(), scene = new FlatScene(), frame = { frames: { scene: galaxy, known: [galaxy, system] }, camera, scene, force: false };
    scene.space(galaxy);
    vi.spyOn(galaxies, 'galaxyScene').mockImplementation(out => { out.add(giver); return succeeded({ watts: [0, 0, 0], diffuseW: [0, 0, 0] } as unknown as galaxies.Inventory); });
    Object.assign(scene.spaces[0]!, { light: { address: 'g', watts: [1, 1, 1], parts: [], regions: { key: 'none' } } });
    Object.assign(collector, { skyWay: way, skySlots: 24, skyFiner, ensurePoints: () => undefined });
    const key = collector.matterSignature(frame, hosts), { customVolumes } = valueOf(collector.collectMatter(frame, hosts));
    return { key, hooks: customVolumes.map(({ hookId }) => hookId), blocks: customVolumes.at(-1)!.blocks!.length };
  };
  const [dark, live, sky] = [laid('dark'), laid('live'), laid('sky')];
  expect(dark.hooks).toEqual([KEPT_SKY_HOOK]);
  expect(live.hooks).toEqual([GALAXY_HOOK, KEPT_SKY_HOOK]);
  expect(sky.hooks).toEqual(live.hooks);
  expect(dark.key).not.toBe(live.key);
  expect(sky.key).toBe(live.key);
  const finer = laid('sky', [160, 0]);
  expect(finer.blocks).toBe(sky.blocks + 1);
  expect(finer.key).toBe(sky.key + '|F:160+0');
});
