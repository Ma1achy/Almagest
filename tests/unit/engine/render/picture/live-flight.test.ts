import { afterEach, expect, it, vi } from 'vitest';
import { parsecM } from '../../../../../src/core/physics/constants';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { Collector } from '../../../../../src/engine/render/picture/collect';
import * as packing from '../../../../../src/engine/render/picture/pack';
import { RenewedPlaces } from '../../../../../src/engine/render/picture/renew';
import { createSurfaceHitGrid, LightScene, SURFACE_HIT_FLOATS, writeSurfaceHit, type BodyShaderPart, type CustomVolumeGiver } from '../../../../../src/engine/render/picture/contract';
import { pictureExact, pictureMode } from '../../../../../src/engine/render/picture/mode';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import { traceReference } from '../../../../../src/engine/render/picture/reference';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { steps } from '../../../../../src/universe/time/clock';
import { airHost } from '../../../../../src/engine/render/volume/air/part';
import { packPuffVolume } from '../../../../../src/engine/render/volume/clouds/puffs';
import { valueOf } from '../../../names/value';
import { strictGpuDevice } from './strict-device';
import { runGpuBinnedPicture } from './wgsl-run';

// source: OURS, the programs of the picture are loaded and opened in the background, a second or more beside other tests
const OPENS_MS = 60_000;
// a picture passes into the next in 200 ms, so a loop of frames needs a clock that goes on
const timePasses = () => { let nowMs = performance.now(); vi.spyOn(performance, 'now').mockImplementation(() => nowMs); return (ms: number) => { nowMs += ms; }; };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function makeGalaxyFlatScene(frames: ReturnType<typeof flightFrames>, starCount: number): FlatScene {
  const scene = new FlatScene();
  const spaceIndex = scene.space(frames.scene);
  const space = scene.spaces[spaceIndex]! as LuminousSpace & { emitters?: { address: string; galaxyAddress: string; positionM: [number, number, number]; radiusM: number; watts: [number, number, number] }[] };
  space.light = {
    address: 'galaxy-test',
    watts: [1e36, 1.2e36, 1.1e36],
    parts: [],
    regions: { key: 'hii-0', count: 1, rows: Float32Array.of(0, 0, -2000, 15, 1e32, 2e31, 2e31), takenW: [1e32, 2e31, 2e31] },
  };
  space.emitters = [];
  for (let s = 0; s < starCount; s++) {
    const angle = (s * 2.399963229728653) % (2 * Math.PI);
    const r = 100 + (s % 400);
    space.emitters.push({
      address: `star-${s}`,
      galaxyAddress: 'galaxy-test',
      positionM: [Math.cos(angle) * r * parsecM, Math.sin(angle) * r * parsecM, -2000 * parsecM],
      radiusM: 6.96e8,
      watts: [4e26, 4.5e26, 4.2e26],
    });
  }
  return scene;
}

it('shows a complete picture every moving frame in flight, settles when still, and switches cleanly to exact mode', async () => {
  const sim = strictGpuDevice({ stats: { lit: 200, totalSamples: 800, maxSamples: 8, refWm2Sr: 0.4 } });
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  expect(sim.buffers.mock.calls.filter(([desc]) => desc.size > 16 << 20)).toEqual([]);
  const wake = vi.fn();
  host.onPicture = wake;
  const frames = flightFrames(1);
  const baseCamera = { ...defaultCamera(320, 240), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera: baseCamera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const scene = makeGalaxyFlatScene(frames, 200);

  host.lightMode = 'light';
  expect(host.lightExact).toBe(false);
  host.prepare({ scene, camera: baseCamera, frames, reading, force: false });
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));

  for (let f = 0; f < 20; f++) {
    const yaw = f * 0.03;
    const camera = { ...baseCamera, flyQuat: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] as [number, number, number, number] };
    sim.dispatches.length = 0;
    expect(host.prepare({ scene, camera, frames, reading, force: false })).toBe(true);
    host.draw({ scene, camera, frames, reading, force: false });
    expect(sim.dispatches.some(d => d.label === 'Project light primitives')).toBe(true);
    expect(sim.dispatches.some(d => d.label === 'Reproject light radiance')).toBe(true);
    expect(sim.dispatches.some(d => d.label === 'Compose light tiles')).toBe(true);
    expect(sim.dispatches.some(d => d.label === 'Resolve light radiance')).toBe(true);
    expect(sim.dispatches.some(d => d.label === 'Develop light screen')).toBe(true);
    expect(host.lightStats!.lightPixels).toBe(320 * 240);
    expect(host.lightStats!.lightStride).toBe(4);
    if (f > 0) {
      expect(host.lightStats!.lightMatterUploadedBytes).toBe(0);
    }
  }

  const stillCamera = { ...baseCamera, flyQuat: [0, Math.sin(0.57 / 2), 0, Math.cos(0.57 / 2)] as [number, number, number, number] };
  let settleSteps = 0;
  const passes = timePasses();
  while (host.lightWaiting && settleSteps < 20) {
    sim.dispatches.length = 0;
    expect(host.prepare({ scene, camera: stillCamera, frames, reading, force: false })).toBe(true);
    host.draw({ scene, camera: stillCamera, frames, reading, force: false });
    expect(sim.dispatches.some(d => d.label === 'Project light primitives')).toBe(false);
    expect(sim.dispatches.some(d => d.label === 'Reproject light radiance')).toBe(false);
    expect(sim.dispatches.some(d => d.label === 'Develop light screen')).toBe(true);
    passes(250);
    settleSteps++;
  }
  // source: work-bounds.ts raySweeps, fifteen sweeps for the pixels beside the lattice and three before them for the blocks with an edge, one a frame here
  expect(settleSteps).toBe(18);
  expect(host.lightWaiting).toBe(false);
  expect(host.lightStats!.lightSettled).toBe(1);

  expect(pictureMode('light-picture/exact')).toBe('light');
  expect(pictureExact('light-picture/exact')).toBe(true);
  expect(pictureExact('interstellar/light')).toBe(false);

  host.lightExact = true;
  sim.dispatches.length = 0;
  expect(host.prepare({ scene, camera: stillCamera, frames, reading, force: false })).toBe(true);
  host.draw({ scene, camera: stillCamera, frames, reading, force: false });
  expect(host.lightStats!.lightExact).toBe(1);
  expect(host.lightStats!.lightStride).toBe(1);
  expect(sim.dispatches.some(d => d.label === 'Reproject light radiance')).toBe(false);
  host.destroy();
});

it('never gathers, packs or uploads a galaxy and 4000 stars again on head turns', async () => {
  const sim = strictGpuDevice();
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const frames = flightFrames(1);
  const baseCamera = { ...defaultCamera(640, 360), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera: baseCamera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const scene = makeGalaxyFlatScene(frames, 4000);

  host.lightMode = 'light';
  host.prepare({ scene, camera: baseCamera, frames, reading, force: false });
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));

  expect(host.prepare({ scene, camera: baseCamera, frames, reading, force: false })).toBe(true);
  host.draw({ scene, camera: baseCamera, frames, reading, force: false });
  const initialPrimBytes = sim.writtenBytesByLabel.get('Picture primitives') ?? 0;
  const initialIndexBytes = sim.writtenBytesByLabel.get('Picture primitive index') ?? 0;
  expect(initialPrimBytes).toBeGreaterThan(100_000);
  expect(initialIndexBytes).toBeGreaterThan(15_000);
  expect(host.lightStats!.lightPrimitiveCount).toBe(4002);

  const gatherMatter = vi.spyOn(Collector.prototype, 'collectMatter');
  const packMatter = vi.spyOn(packing, 'packLightMatter');
  for (let i = 1; i <= 10; i++) {
    const yaw = i * 0.05;
    const camera = { ...baseCamera, flyQuat: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] as [number, number, number, number] };
    sim.dispatches.length = 0;
    expect(host.prepare({ scene, camera, frames, reading, force: false })).toBe(true);
    host.draw({ scene, camera, frames, reading, force: false });
    expect(sim.dispatches.some(d => d.label === 'Project light primitives')).toBe(true);
    expect(sim.dispatches.some(d => d.label === 'Develop light screen')).toBe(true);
    expect(host.lightStats!.lightMatterUploadedBytes).toBe(0);
    expect(gatherMatter).not.toHaveBeenCalled();
    expect(packMatter).not.toHaveBeenCalled();
  }

  expect(sim.writtenBytesByLabel.get('Picture primitives')).toBe(initialPrimBytes);
  expect(sim.writtenBytesByLabel.get('Picture primitive index')).toBe(initialIndexBytes);
  host.destroy();
});

it('matches traceReference with GPU-binned frameLocal matter and converges live sparse rendering to exact bit-for-bit', () => {
  const channels = valueOf(channelsOf(visibleBands));
  const frames = flightFrames(1);
  const camera = { ...defaultCamera(16, 16), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number] };
  const flatScene = new FlatScene();
  flatScene.space(frames.scene);
  const view = new FlatView();
  view.update(camera, frames, flatScene.spaces);

  const lightScene = new LightScene({ width: 16, height: 16, focalPx: 14 }, visibleBands, channels);
  lightScene.add({
    kind: 'volume',
    address: 'box-frame-local',
    shape: { type: 'box', frame: 0, least: [-20, -20, -120], edge: 40, unitM: 1, frameLocal: true },
    emissionWm3Sr: [0.008, 0.004, 0.002],
    extinctionPerM: [0.015, 0.01, 0.005],
    scatteringWm3Sr: [0, 0, 0],
  });
  lightScene.add({
    kind: 'frame-point',
    address: 'star-frame-local',
    frame: 0,
    position: [0, 0, -140],
    unitM: 1,
    radiusM: 0,
    powerW: [4e5, 3e5, 2e5],
  });
  lightScene.add({
    kind: 'far',
    address: 'far-bg',
    radianceWm2Sr: [0.01, 0.015, 0.02],
  });

  const cpu = traceReference(lightScene, view);
  const gpuExact = runGpuBinnedPicture(lightScene, { view, stride: 1, settleFrames: 1 });

  for (let i = 0; i < 16 * 16 * 3; i++) {
    const diff = Math.abs(gpuExact.radianceWm2Sr[i]! - cpu.radianceWm2Sr[i]!);
    const scale = Math.max(1e-5, Math.abs(cpu.radianceWm2Sr[i]!));
    // source: ten bits for the root of the share of a point's light that comes through
    expect(diff / scale).toBeLessThan(2e-3);
  }

  const gpuLiveFrame0 = runGpuBinnedPicture(lightScene, { view, stride: 2, settleFrames: 1 });
  expect(gpuLiveFrame0.litPixels).toBeGreaterThan(0);
  for (let i = 0; i < 16 * 16; i++) {
    const luma = gpuLiveFrame0.radianceWm2Sr[3 * i]! + gpuLiveFrame0.radianceWm2Sr[3 * i + 1]! + gpuLiveFrame0.radianceWm2Sr[3 * i + 2]!;
    expect(luma).toBeGreaterThan(0);
  }

  const gpuLiveSettled = runGpuBinnedPicture(lightScene, { view, stride: 2, settleFrames: 4 });
  for (let i = 0; i < 16 * 16 * 3; i++) {
    expect(gpuLiveSettled.radianceWm2Sr[i]).toBe(gpuExact.radianceWm2Sr[i]);
  }
});

it('supports GPU surface-hit hosts with normals and shader-function volumes in the same compose pass', async () => {
  const channels = valueOf(channelsOf(visibleBands));
  const frames = flightFrames(1);
  const camera = { ...defaultCamera(16, 16), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number] };
  const flatScene = new FlatScene();
  flatScene.space(frames.scene);
  const view = new FlatView();
  view.update(camera, frames, flatScene.spaces);

  const volumePart: BodyShaderPart = {
    id: 'test-slab-volume',
    space: 'body',
    hookId: 7,
    modules: [`
fn test_vol_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  test_vol_at = 0.0;
  let d0 = prim_data[primOff + 2u].x;
  let d1 = min(prim_data[primOff + 2u].y, opaqueM);
  return select(vec2f(1.0, 0.0), vec2f(d0, d1), d1 > d0);
}
var<private> test_vol_at: f32;
fn test_vol_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let row = prim_data[primOff + 2u];
  let lengthM = min(toM, row.y) - max(test_vol_at, row.x);
  test_vol_at = toM;
  let left = exp(-row.w * lengthM);
  return VolumePart(vec3f(1.0, 0.5, 0.25) * row.z * (1.0 - left) / row.w, vec3f(left), 1u);
}
fn test_vol_begin() {}
fn test_vol_reading(reading: u32) -> u32 { return 0u; }
`],
    spanFn: 'test_vol_span',
    goFn: 'test_vol_go',
    beginFn: 'test_vol_begin',
    readingFn: 'test_vol_reading',
  };

  const lightScene = new LightScene({ width: 16, height: 16, focalPx: 14 }, visibleBands, channels);
  const hits = createSurfaceHitGrid(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 8; x < 16; x++) {
      writeSurfaceHit(hits, x, y, {
        distanceM: 50,
        normal: [0, 0, 1],
        emittedWm2Sr: [0.5, 0.2, 0.1],
        reflectedWm2Sr: [0.1, 0.1, 0.1],
        transmission: [0, 0, 0],
        emitterId: 42,
      });
    }
  }
  lightScene.surfaceHits = hits;
  const cloud: CustomVolumeGiver = {
    kind: 'custom-volume',
    address: 'custom-cloud',
    frame: 0,
    least: [-100, -100, -150],
    edge: 200,
    unitM: 1,
    hookId: 7,
    params: [10, 100, 0.01, 0.02],
  };
  lightScene.add(cloud);
  lightScene.add({ kind: 'far', address: 'far', radianceWm2Sr: [0.2, 0.2, 0.2] });

  const gpu = runGpuBinnedPicture(lightScene, { view, volumeParts: [volumePart] });
  const leftIdx = 8 * 16 + 2;
  const rightIdx = 8 * 16 + 12;
  const expectedLeftR = 0.01 * (1 - Math.exp(-0.02 * 90)) / 0.02 + 0.2 * Math.exp(-0.02 * 90);
  const expectedRightR = 0.01 * (1 - Math.exp(-0.02 * 40)) / 0.02 + 0.6 * Math.exp(-0.02 * 40);
  expect(gpu.radianceWm2Sr[3 * leftIdx]!).toBeCloseTo(expectedLeftR, 3);
  expect(gpu.radianceWm2Sr[3 * rightIdx]!).toBeCloseTo(expectedRightR, 3);
  expect(gpu.depthM[rightIdx]).toBeCloseTo(30, 3);

  const sim = strictGpuDevice();
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  let encodedHits = 0;
  let receivedStride = 0;
  const mockSurfaceHost: Host<FlatFrame> = {
    name: 'surface',
    needs: ['scene'],
    bytes: 0,
    chipMs: null,
    prepare: () => true,
    draw: () => false,
    destroy() {},
    encodeSurfaceHits(_frame, { target }) {
      encodedHits++;
      receivedStride = target.strideFloats;
      target.markWritten();
      return succeeded(undefined);
    },
    giveLight(_frame, picture) {
      picture.add(cloud);
      return succeeded(undefined);
    },
    volumeShaderParts: () => [volumePart],
  };
  host.picture.add(mockSurfaceHost);
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, flatScene);
  host.lightMode = 'light';
  host.prepare({ scene: flatScene, camera, frames, reading, force: false });
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));

  expect(host.prepare({ scene: flatScene, camera, frames, reading, force: false })).toBe(true);
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES + 1), OPENS_MS);
  host.draw({ scene: flatScene, camera, frames, reading, force: false });
  expect(encodedHits).toBe(1);
  expect(receivedStride).toBe(SURFACE_HIT_FLOATS);

  let revision = 0;
  const wide = { ...camera, width: 640, height: 480 };
  const show = () => { host.prepare({ scene: flatScene, camera: wide, frames, reading, force: true }); host.draw({ scene: flatScene, camera: wide, frames, reading, force: true }); };
  Object.defineProperty(mockSurfaceHost, 'surfaceRevision', { get: () => String(revision) });
  show();
  await new Promise(resolve => setTimeout(resolve, 0));
  show();
  for (let i = 0; i < 400 && !host.lightStats!.lightRounds; i++) show();
  expect(host.lightStats!.lightRounds).toBeGreaterThan(0);
  for (const [found, keeps] of [[[[0, 0, wide.width, wide.height]], true], [undefined, false]] as const) {
    const since = vi.spyOn(RenewedPlaces.prototype, 'since').mockReturnValueOnce(found);
    revision++;
    let early = 0;
    const passes = timePasses();
    sim.dispatches.length = 0;
    show();
    since.mockRestore();
    expect(host.lightStats!.lightRounds).toBe(0);
    for (let i = 0; i < 400 && !host.lightStats!.lightRounds; i++) {
      early += sim.dispatches.filter(({ label }) => label === 'Resolve light radiance').length;
      sim.dispatches.length = 0;
      passes(keeps ? 1 : 250);
      show();
    }
    expect(early > 0).toBe(!keeps);
    expect(sim.dispatches.some(({ label }) => label === 'Resolve light radiance')).toBe(true);
  }
  host.destroy();
});

it('preserves reprojected pinpoint stars without erasing them or smearing 9x9 blobs into empty space during live stride-4 flight', () => {
  const channels = valueOf(channelsOf(visibleBands));
  const view = { width: 16, height: 16, focalPx: 32 };
  const makeStarScene = (shiftX: number) => {
    const s = new LightScene(view, visibleBands, channels);
    s.add({
      kind: 'volume',
      address: 'thin-air',
      shape: { type: 'slab', fromM: 100, toM: 200 },
      emissionWm3Sr: [1e-10, 1e-10, 1e-10],
      extinctionPerM: [1e-6, 1e-6, 1e-6],
      scatteringWm3Sr: [0, 0, 0],
    });
    const z = 1e6;
    const x1 = ((3.5 + shiftX - 8) / 32) * z;
    const y1 = ((3.5 - 8) / 32) * z;
    const x2 = ((10.5 + shiftX - 8) / 32) * z;
    const y2 = ((10.5 - 8) / 32) * z;
    s.add({ kind: 'point', address: 's1', centreM: [x1, y1, z], radiusM: 0, irradianceWm2: [10, 10, 10] });
    s.add({ kind: 'point', address: 's2', centreM: [x2, y2, z], radiusM: 0, irradianceWm2: [10, 10, 10] });
    return s;
  };

  const prev = runGpuBinnedPicture(makeStarScene(0), { stride: 1, settleFrames: 1 });
  const live = runGpuBinnedPicture(makeStarScene(0), {
    stride: 4,
    settleFrames: 1,
    previous: prev,
  });

  const star1 = 3 * 16 + 3;
  const star2 = 10 * 16 + 10;
  const emptyNearStar1 = 3 * 16 + 5;
  expect(live.radianceWm2Sr[3 * star1]!).toBeGreaterThan(100);
  expect(live.radianceWm2Sr[3 * star2]!).toBeGreaterThan(100);
  expect(live.radianceWm2Sr[3 * emptyNearStar1]!).toBeLessThan(1e-6);
});

it('draws a standing picture whole before far tiles restart it, and takes a galaxy that comes once its coarsest whole lattice stands', async () => {
  const sim = strictGpuDevice({ stats: { lit: 200, totalSamples: 800, maxSamples: 8, refWm2Sr: 0.4 } });
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
  const camera = { ...defaultCamera(1280, 960), mode: 'fly' as const };
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const scene = makeGalaxyFlatScene(frames, 20), space = scene.spaces[0]! as LuminousSpace;
  const far = (revision: number) => ({ count: 1, data: new Float32Array(12), generalCandidates: 0, hasOpaque: false, revision, bands: { rows: new Float32Array(4), limitM: 1 } });
  scene.webLight = far(1);
  host.lightMode = 'light';
  const show = () => { host.prepare({ scene, camera, frames, reading, force: false }); host.draw({ scene, camera, frames, reading, force: false }); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  show();
  const packed = vi.spyOn(packing, 'packLightMatter'), told = Collector.prototype.matterSignature;
  let choice = 420;
  scene.webLight = far(2);
  show();
  expect(host.lightWaiting).toBe(true);
  expect(packed).not.toHaveBeenCalled();
  vi.spyOn(Collector.prototype, 'matterSignature').mockImplementation(function (this: Collector, ...given) { return told.apply(this, given) + '|H:' + ++choice + '/960/600'; });
  for (let i = 0; i < 100 && !packed.mock.calls.length; i++) show();
  expect(host.lightStats!.lightRounds).toBe(0);
  packed.mockClear();
  for (let i = 3; i < 8; i++) { scene.webLight = far(i); show(); }
  expect(packed, 'the number of a choice is no new matter').not.toHaveBeenCalled();
  space.light = { ...space.light!, watts: [2e36, 2e36, 2e36] };
  for (let i = 0; i < 100 && !packed.mock.calls.length; i++) show();
  expect(packed).toHaveBeenCalledTimes(1);
  expect(host.lightStats!.lightRounds, 'before each pixel has its ray').toBe(0);
  const { light } = space;
  space.light = { ...light!, bands: 'other filters', watts: [3e36, 1e36, 1e36] };
  show();
  expect(packed, 'light through other filters is not drawn').toHaveBeenCalledTimes(1);
  space.light = light;
  show();
  scene.webLight = far(9);
  for (let i = 0; i < 400 && packed.mock.calls.length < 2; i++) { expect(host.lightWaiting).toBe(true); show(); }
  expect(packed).toHaveBeenCalledTimes(2);
});

it('times the tiles it sends where the chip has a clock, and draws the same tiles', async () => {
  const drawn = async (timestamps: boolean) => {
    const sim = strictGpuDevice({ timestamps, stats: { lit: 200, totalSamples: 800, maxSamples: 8, refWm2Sr: 0.4 } });
    const host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
    const camera = { ...defaultCamera(1280, 960), mode: 'fly' as const };
    const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
    const scene = makeGalaxyFlatScene(frames, 20);
    host.lightMode = 'light';
    const show = () => { host.prepare({ scene, camera, frames, reading, force: false }); host.draw({ scene, camera, frames, reading, force: false }); };
    show();
    await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
    await new Promise(resolve => setTimeout(resolve, 0));
    const groups: number[] = [];
    for (let i = 0; i < 40; i++) {
      sim.dispatches.length = 0;
      show();
      await new Promise(resolve => setTimeout(resolve, 0));
      groups.push(sim.dispatches.filter(({ label }) => label === 'Compose light tiles').length);
    }
    return { groups, settled: host.lightStats!.lightSettled === 1 };
  };
  const plain = await drawn(false), timed = await drawn(true);
  expect(plain.settled).toBe(true);
  expect(timed.settled).toBe(true);
  expect(timed.groups[0], 'the lists of the tiles are read first').toBe(0);
  expect(Math.max(...timed.groups)).toBeGreaterThanOrEqual(plain.groups[0]!);
});

it('keeps the light it has gathered while ground and light arrive together, also when the eye moves on', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = makeGalaxyFlatScene(frames, 50);
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const plants = { name: 'solid', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, surfaceRevision: '1' } satisfies Host<FlatFrame>;
  host.picture.add(plants);
  host.lightMode = 'light';
  host.prepare({ scene, camera, frames, reading, force: false });
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  const words = vi.spyOn(packing, 'reprojectUniformWords'), { light } = scene.spaces[0]! as LuminousSpace;
  const show = (seen: typeof camera) => {
    words.mockClear();
    host.prepare({ scene, camera: seen, frames, reading, force: true });
    host.draw({ scene, camera: seen, frames, reading, force: true });
    return words.mock.calls.at(-1)?.[2];
  };
  show(camera);
  const arrive = (revision: string) => { plants.surfaceRevision = revision; light!.watts[1]! *= 2; };
  arrive('2');
  expect(show(camera)).not.toBe(false);
  arrive('3');
  expect(show({ ...camera, flyQuat: [0, Math.sin(0.1), 0, Math.cos(0.1)] })).toBe(true);
  host.destroy();
});

it('reaches a ray in every pixel of a world while its ground, trees and clock change in every frame', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = makeGalaxyFlatScene(frames, 50);
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const ground = { name: 'solid', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, surfaceRevision: '1',
    encodeSurfaceHits: () => ({ ok: true as const, value: undefined }) } satisfies Host<FlatFrame>;
  host.picture.add(ground);
  host.lightMode = 'light';
  const show = () => { host.prepare({ scene, camera, frames, reading, force: true }); host.draw({ scene, camera, frames, reading, force: true }); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  let rounds = 0;
  for (let i = 0; i < 400 && !rounds; i++) {
    ground.surfaceRevision = String(i);
    show();
    rounds = host.lightStats?.lightRounds ?? 0;
  }
  expect(rounds).toBeGreaterThan(0);
  host.destroy();
});

it('gathers round after round for a standing eye in the air of a launch while the clock of its smoke runs', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1), R = 1e24, up: [number, number, number] = [0, 0, 1];
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = makeGalaxyFlatScene(frames, 50);
  const born = [{ bornS: 1, atM: [0, 0, 6.3712e6] as [number, number, number], drift: [1, 0, 2] as [number, number, number], grow: 3, wideM: 20, covers: 1e5, longM: 0, until: -768, burnt: 0, windMS: [0, 0, 0] as [number, number, number] }];
  Object.assign(scene.spaces[0]!, { airColumns: [{ address: 'pad', key: 'air', radiusM: R, outerKm: 60, east: [1, 0, 0], up }], volumes: [packPuffVolume({ born, up, cellM: 10, untilS: 20 }, 6.371e6, up)] });
  vi.spyOn(scene.volumes, 'get').mockReturnValue({ key: 'air', revision: 1, data: new Float32Array(1024) });
  const ground = { name: 'solid', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, surfaceRevision: '1',
    encodeSurfaceHits: () => ({ ok: true as const, value: undefined }) } satisfies Host<FlatFrame>;
  host.picture.add(ground);
  host.picture.add(airHost());
  host.lightMode = 'light';
  let second = 0;
  const show = () => {
    const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: steps(++second / 60) }, { budget: 1, errorPx: 1 }, new FlatScene());
    host.prepare({ scene, camera, frames, reading, force: true });
    host.draw({ scene, camera, frames, reading, force: true });
    return host.lightStats!;
  };
  show();
  await vi.waitFor(() => { show(); expect(host.instrument).toBeDefined(); expect(host.lightStats?.lightRounds ?? 0).toBeGreaterThan(0); }, OPENS_MS);
  const restarts = host.lightStats!.lightRestarts, rounds = host.lightStats!.lightRounds;
  for (let i = 0; i < 400 && host.lightStats!.lightRounds <= rounds; i++) show();
  expect(host.lightStats!.lightRounds).toBeGreaterThan(rounds);
  expect(host.lightStats!.lightRestarts).toBe(restarts);
  host.destroy();
});

it('keeps the last whole picture where matter comes before a standing eye, until the first sweep of the new one is whole', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = makeGalaxyFlatScene(frames, 50);
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const ground = { name: 'solid', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, surfaceRevision: '1',
    encodeSurfaceHits: () => ({ ok: true as const, value: undefined }) } satisfies Host<FlatFrame>;
  host.picture.add(ground);
  host.lightMode = 'light';
  const show = () => { host.prepare({ scene, camera, frames, reading, force: true }); host.draw({ scene, camera, frames, reading, force: true }); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  for (let i = 0; i < 400 && !(host.lightStats?.lightRounds); i++) show();
  const reproject = vi.spyOn(packing, 'reprojectUniformWords');
  const since = vi.spyOn(RenewedPlaces.prototype, 'since').mockReturnValueOnce(undefined);
  ground.surfaceRevision = '2';
  show();
  expect(since).toHaveBeenCalled();
  expect(reproject.mock.calls.at(-1)?.[2]).toBe(false);
  reproject.mockRestore();
  since.mockRestore();
  host.destroy();
});

it('gives the frame its coarsest whole lattice before a place where matter has come gets its rays, and does not settle before that place has them', async () => {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
  const camera = { ...defaultCamera(320, 240), mode: 'fly' as const }, scene = makeGalaxyFlatScene(frames, 50);
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const ground = { name: 'solid', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, surfaceRevision: '1',
    encodeSurfaceHits: () => ({ ok: true as const, value: undefined }) } satisfies Host<FlatFrame>;
  host.picture.add(ground);
  host.lightMode = 'light';
  const show = () => { host.prepare({ scene, camera, frames, reading, force: true }); host.draw({ scene, camera, frames, reading, force: true }); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), OPENS_MS);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), OPENS_MS);
  await new Promise(resolve => setTimeout(resolve, 0));
  show();
  expect(host.lightStats!.lightRounds).toBe(0);
  const compose = vi.spyOn(packing, 'composeUniformWords'), placed = () => compose.mock.calls.some(call => call[10] !== undefined);
  const since = vi.spyOn(RenewedPlaces.prototype, 'since').mockReturnValueOnce([[32, 32, 64, 64]]);
  ground.surfaceRevision = '2';
  show();
  since.mockRestore();
  for (let i = 0; i < 400 && !placed(); i++) { expect(host.lightStats!.lightSettled).toBe(0); show(); }
  for (let i = 0; i < 400 && !host.lightStats!.lightSettled; i++) show();
  expect(placed()).toBe(true);
  expect(host.lightStats!.lightSettled).toBe(1);
  host.destroy();
});
