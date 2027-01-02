import { describe, expect, it, vi } from 'vitest';
import { childFrame, PC_PER_KM, type Frame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { sight } from '../../../../../src/engine/render/picture/projection';
import {
  cameraFrameInSpace,
  openPetrovaGpuCameraChain,
  openStarLifeHost,
  StarLifeBodyHost,
} from '../../../../../src/engine/render/star-life/host.gpu';
import { giveStarLifeLight, isPetrovaBand, petrovaBands, petrovaBandWeights } from '../../../../../src/engine/render/star-life/light';
import { seededStarArcField } from '../../../../../src/engine/render/star-life/record';
import { petrovaShaders } from '../../../../../src/engine/render/star-life/shaders';
import { starLifeWorld, type StarLifeSpace } from '../../../../../src/engine/render/star-life/world';
import { Lines } from '../../../../../src/makers/life/star-life/flight/field-lines';
import { solveBodyEnvironment } from '../../../../../src/makers/cosmos/magnetism/face';
import { PETROVA_FILTER } from '../../../../../src/makers/life/star-life/growth/filter';
import { queryNearbyOrigins } from '../../../../../src/makers/life/star-life/growth/spread';
import type { StarLifeNeighbour, StarLifeTree } from '../../../../../src/makers/life/star-life/gives';
import plug from '../../../../../src/makers/life/star-life/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { isOn } from '../../../../../src/session/plug/register';
import type { Plug } from '../../../../../src/session/plug/contract';
import { galaxySeed } from '../../../../../src/universe/address';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { emptyInventory } from '../../../../../src/universe/elements';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { bodyOf, type Body } from '../../../../../src/universe/systems/record';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { SUN_HOST } from '../../../makers/life/star-life/sun-host';
import { able as nativeAvailable, drawNative } from '../../../helpers/native';

const GALAXY = '10/273/448/247/0';
const STAR_PLACE = [8, 12, 3, 0, 17] as const;
const CRADLE_PLACE = [8, 12, 3, 0, 18] as const;
const ADDRESS = placeKey({ galaxy: GALAXY, star: STAR_PLACE, body: 'A' });
const CRADLE = placeKey({ galaxy: GALAXY, star: CRADLE_PLACE, body: 'A' });
const ENABLED = { imagined: 1, peoples: 0 };

function makeQuarrySystem(seed: number) {
  const system = makeSystem({ seed: 12, mass: 1, age: 4.6, metals: 0 });
  const star: Body = {
    ...bodyOf(system, 'A')!,
    seed,
    mass: SUN_HOST.massKg,
    radius: SUN_HOST.radiusM,
    temperature: SUN_HOST.temperatureK,
    day: SUN_HOST.rotationPeriodS,
    about: null,
    orbit: null,
  };
  const planet = bodyOf(system, 'AC2')!;
  const mix = planet.mix!;
  const quarry: Body = {
    ...planet,
    about: star.id,
    air: 9.2e6,
    mix: { ...mix, gases: { co2: 0.965 }, layers: { ...mix.layers, air: { ...emptyInventory(), C: 1e-5 } } },
  };
  return { ...system, bodies: [star, quarry], pairs: [] };
}

function seededOutbreakVisit(imagined = 1) {
  const galaxy = catalogueAddress(GALAXY);
  if (!galaxy.ok) throw Error('Invalid fixture galaxy');
  const seed = galaxySeed(1, galaxy.value);
  const surveyDate = steps(9000 * YEAR_S);
  let origin;
  for (let x = -1000; x <= 1000 && !origin; x += 50) {
    const found = queryNearbyOrigins(seed, [x, 0, 0], surveyDate, ENABLED);
    if (found.ok) origin = found.value.find(one => one.born < surveyDate - steps(5000 * YEAR_S));
  }
  if (!origin) throw Error('No fixture origin found');
  const cradleLoc: StarLifeNeighbour = { address: CRADLE, atPc: origin.at, gasPerCm3: 0.1 };
  const [x, y, z] = origin.at;
  const starLoc: StarLifeNeighbour = { address: ADDRESS, atPc: [x + 0.25, y, z], gasPerCm3: 0.1 };
  const locations: StarLifeTree = {
    near: () => [],
    starsPerPc3: () => succeeded(0),
    starLife: {
      locate: () => succeeded(starLoc),
      within: () => succeeded([starLoc, cradleLoc]),
    },
  };
  const targetSys = makeQuarrySystem(12);
  const cradleSys = makeQuarrySystem(13);
  const sysAt = (address: string) => {
    const parsed = placeParts(address);
    return parsed.ok && parsed.value.star?.[4] === 18 ? cradleSys : targetSys;
  };
  const clocks: Plug = {
    id: 'test-stars',
    name: 'Test stars',
    ticket: 'test-stars',
    gives: {
      ages: {
        open: async () => ({
          of: async ({ address, moment }) => succeeded({
            phase: 'living' as const,
            stage: 'main sequence',
            ageGyr: 4.6,
            born: null,
            changes: [],
            system: {
              ageGyr: 4.6,
              system: sysAt(address),
              moment,
              tracks: new Map(),
              water: { innerAu: 0, outerAu: 0 },
              gone: new Map(),
            },
          }),
        }),
      },
      magnetism: {
        open: async () => ({
          of: async ({ address, moment }) => {
            const solved = solveBodyEnvironment(sysAt(address), 'A', moment);
            if (!solved.ok) throw Error(solved.error.kind);
            return succeeded(solved.value);
          },
        }),
      },
      'star-tree': { open: async () => ({ of: async () => succeeded(locations) }) },
    },
  };
  const how = { ...ENABLED, imagined };
  const take = facesFor([plug, clocks], { seed: 1, how })(plug);
  return { take, how, surveyDate, targetSys };
}

function makeMockGpuDevice() {
  const events: string[] = [];
  const pipelines: string[] = [];
  const makeTex = (desc: GPUTextureDescriptor) => ({
    label: desc.label ?? '',
    width: Array.isArray(desc.size) ? desc.size[0]! : (desc.size as GPUExtent3DDict).width,
    height: Array.isArray(desc.size) ? (desc.size[1] ?? 1) : ((desc.size as GPUExtent3DDict).height ?? 1),
    createView: () => ({}),
    destroy: () => {},
  });
  const makeBuf = (desc: GPUBufferDescriptor) => ({
    label: desc.label ?? '',
    size: desc.size,
    usage: desc.usage,
    destroy: () => {},
  });
  const encoder = () => ({
    beginComputePass: (desc?: GPUComputePassDescriptor) => {
      events.push(`compute:${desc?.label ?? ''}`);
      return {
        setPipeline: () => {},
        setBindGroup: () => {},
        dispatchWorkgroups: () => {},
        end: () => {},
      };
    },
    beginRenderPass: (desc: GPURenderPassDescriptor) => {
      events.push(`render:${desc.label ?? ''}`);
      return {
        setPipeline: (p: { label?: string }) => { events.push(`pipe:${p.label ?? ''}`); },
        setBindGroup: () => {},
        draw: () => { events.push(`draw:${desc.label ?? ''}`); },
        drawIndirect: () => { events.push(`drawIndirect:${desc.label ?? ''}`); },
        end: () => {},
      };
    },
    finish: () => ({}),
  });
  const device = {
    createShaderModule: (d: GPUShaderModuleDescriptor) => {
      events.push(`shader:${d.label ?? ''}`);
      return { label: d.label ?? '' };
    },
    createComputePipelineAsync: async (d: GPUComputePipelineDescriptor) => {
      pipelines.push(d.label ?? '');
      return { label: d.label ?? '', getBindGroupLayout: () => ({}) };
    },
    createRenderPipelineAsync: async (d: GPURenderPipelineDescriptor) => {
      pipelines.push(d.label ?? '');
      return { label: d.label ?? '', getBindGroupLayout: () => ({}) };
    },
    createRenderPipeline: (d: GPURenderPipelineDescriptor) => {
      pipelines.push(d.label ?? '');
      return { label: d.label ?? '', getBindGroupLayout: () => ({}) };
    },
    createBindGroupLayout: () => ({}),
    createPipelineLayout: () => ({}),
    createBuffer: makeBuf,
    createTexture: makeTex,
    createSampler: () => ({}),
    createBindGroup: () => ({}),
    createCommandEncoder: encoder,
    queue: {
      writeBuffer: () => {},
      submit: () => { events.push('submit'); },
    },
  } as unknown as GPUDevice;
  return { device, events, pipelines };
}

describe('star-life live page wiring (world + body host + light contract + tools)', () => {
  it('stays off by default when imagined life is 0', () => {
    expect(plug.onlyWith).toBe('imagined');
    expect(isOn(plug, { imagined: 0, peoples: 0 } as never)).toBe(false);
    expect(isOn(plug, { imagined: 1, peoples: 0 } as never)).toBe(true);
    expect(plug.views?.map(v => v.id)).toEqual(['petrova', 'petrova-line-only']);
  });

  it('attaches structuredClone-safe Petrova records onto FlatScene spaces in petrova, petrova-line-only, and light views, and stays silent in visible bare view', async () => {
    const { take, how, surveyDate, targetSys } = seededOutbreakVisit(1);
    let woke = 0;
    const world = starLifeWorld({
      seed: 1,
      how,
      mode: 'everywhere',
      take,
      cause: () => 1,
      wake: () => { woke++; },
    });

    const galaxyFrame: Frame = { id: GALAXY, kind: 'galaxy', parent: null, cell: [0, 0, 0], offset: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unitPc: 1000, cellSize: 1, radius: 1e6 };
    const sysFrame = childFrame(galaxyFrame, { id: `${GALAXY}/sys`, kind: 'system', offset: [0, 0, 0], unitPc: PC_PER_KM / 1000, radius: 1e16 });
    const starBody = bodyOf(targetSys, 'A')!;
    const mockBody = {
      address: ADDRESS,
      place: { galaxy: GALAXY, star: [...STAR_PLACE] as [number, number, number, number, number], body: 'A' },
      sphere: { id: 'A', position: [0, 0, 0] as [number, number, number], radiusM: starBody.radius, temperatureK: starBody.temperature },
      system: sysFrame,
      distanceM: 40 * starBody.radius,
      ring: false,
    };

    const baseRequest = {
      address: GALAXY,
      time: surveyDate,
      nowS: 0,
      viewChanged: true,
      camera: defaultCamera(640, 360),
      room: 0,
      frames: { scene: sysFrame, known: [galaxyFrame, sysFrame] },
      debug: { system: undefined as string | undefined } as never,
    };

    // 1. Normal visible bare view: no Petrova work at all
    world.begin?.(baseRequest as never);
    expect(world.levels({ request: baseRequest as never, camera: baseRequest.camera, bodies: null })).toEqual({});

    // 2. Petrova view: starts async load, then attaches serializable record
    const petrovaReq = { ...baseRequest, debug: { system: 'star-life/petrova' } as never };
    world.begin?.(petrovaReq as never);
    const levels1 = world.levels({ request: petrovaReq as never, camera: petrovaReq.camera, bodies: null });
    const eye = { seed: 1, address: GALAXY, time: surveyDate, camera: petrovaReq.camera, frames: petrovaReq.frames, at: { frame: sysFrame, cell: [0, 0, 0] as const, offset: [0, 0, 40 * starBody.radius] as const }, sceneOffset: [0, 0, 0] as const, focalPx: 500 };
    const items1 = [...levels1['star-life']!.here(mockBody as never, eye as never)];
    expect(items1).toHaveLength(1);
    expect(world.late).toContain(ADDRESS);
    await vi.waitFor(() => { expect(woke).toBeGreaterThan(0); });

    const out = new FlatScene();
    world.begin?.(petrovaReq as never);
    const levels2 = world.levels({ request: petrovaReq as never, camera: petrovaReq.camera, bodies: null });
    const items2 = [...levels2['star-life']!.here(mockBody as never, eye as never)];
    levels2['star-life']!.flat(items2[0]!, eye as never, out, 12, 0);
    const space = out.spaces[0] as StarLifeSpace | undefined;
    expect(space?.starLife).toHaveLength(1);
    const attached = space!.starLife![0]!;
    expect(attached.view).toBe('petrova');
    expect(attached.record.lineFilter.lineOnly).toBe(false);
    expect(attached.record.face.arc.petrovaPowerOutW).toBeGreaterThan(0);
    // Must survive worker -> page structuredClone cleanly
    const cloned = structuredClone(attached);
    expect(cloned.record.address).toBe(ADDRESS);
    expect(world.faults).toEqual([]);

    // 3. petrova-line-only sets lineOnly = true
    const lineOnlyReq = { ...baseRequest, debug: { system: 'star-life/petrova-line-only' } as never };
    const outLineOnly = new FlatScene();
    world.begin?.(lineOnlyReq as never);
    const levels3 = world.levels({ request: lineOnlyReq as never, camera: lineOnlyReq.camera, bodies: null });
    const items3 = [...levels3['star-life']!.here(mockBody as never, eye as never)];
    levels3['star-life']!.flat(items3[0]!, eye as never, outLineOnly, 12, 0);
    expect((outLineOnly.spaces[0] as StarLifeSpace).starLife![0]!.record.lineFilter.lineOnly).toBe(true);
  });

  it('matches FlatView / projection.ts ray directions exactly in cameraFrameInSpace', () => {
    const sysFrame: Frame = { id: 'sys', kind: 'system', parent: null, cell: [0, 0, 0], offset: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unitPc: PC_PER_KM / 1000, cellSize: 1e12, radius: 1e16 };
    const cam = { ...defaultCamera(640, 360), mode: 'fly' as const, flyPos: [30e9, -18e9, 8e9] as [number, number, number], fovYDeg: 40 };
    const frames = { scene: sysFrame, known: [sysFrame] };
    const space = { frame: sysFrame, cell: [0, 0, 0] as [number, number, number] };
    const flatView = new FlatView();
    flatView.update(cam, frames, [space]);
    const refSight = sight(flatView, 0);
    const petrovaCam = cameraFrameInSpace({ camera: cam, frames }, space, [0, 0, 0]);
    const [right, up, ahead] = petrovaCam.rows;
    const view = { width: 640, height: 360, focalPx: petrovaCam.focalPx };
    const pixels: readonly (readonly [number, number])[] = [[320, 180], [100, 60], [540, 300]];
    for (const [x, y] of pixels) {
      const refDir = refSight.ray(view, x, y);
      const px = x + 0.5 - 320;
      const py = y + 0.5 - 180;
      const raw = [
        ahead[0] + (px * right[0] - py * up[0]) / petrovaCam.focalPx,
        ahead[1] + (px * right[1] - py * up[1]) / petrovaCam.focalPx,
        ahead[2] + (px * right[2] - py * up[2]) / petrovaCam.focalPx,
      ];
      const len = Math.hypot(raw[0]!, raw[1]!, raw[2]!);
      expect(raw[0]! / len).toBeCloseTo(refDir[0]!, 5);
      expect(raw[1]! / len).toBeCloseTo(refDir[1]!, 5);
      expect(raw[2]! / len).toBeCloseTo(refDir[2]!, 5);
    }
  });

  it('runs StarLifeBodyHost prepare, draw, and giveLight cleanly through the Petrova pipelines and LightScene contract', async () => {
    const { take, how, surveyDate, targetSys } = seededOutbreakVisit(1);
    const { device, events, pipelines } = makeMockGpuDevice();
    const prevNav = (globalThis as { navigator?: unknown }).navigator;
    const prevBuf = (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage;
    const prevTex = (globalThis as { GPUTextureUsage?: unknown }).GPUTextureUsage;
    const prevStage = (globalThis as { GPUShaderStage?: unknown }).GPUShaderStage;
    Object.defineProperty(globalThis, 'navigator', {
      value: { gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'GPUBufferUsage', {
      value: { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'GPUTextureUsage', {
      value: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'GPUShaderStage', {
      value: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
      configurable: true,
    });
    try {
      const host = (await openStarLifeHost({ device, active: true } as never)) as StarLifeBodyHost;
      expect(pipelines).toContain('petrova light_strands');
      expect(pipelines).toContain('petrova lay_row');
      expect(pipelines).toContain('petrova find_sparks');
      expect(pipelines).toContain('petrova veils');
      expect(pipelines).toContain('petrova sparks');

      // Build a real seeded StarLifeSpace entry via starLifeWorld
      let woke = 0;
      const world = starLifeWorld({ seed: 1, how, mode: 'everywhere', take, cause: () => 1, wake: () => { woke++; } });
      const galaxyFrame: Frame = { id: GALAXY, kind: 'galaxy', parent: null, cell: [0, 0, 0], offset: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unitPc: 1000, cellSize: 1, radius: 1e6 };
      const sysFrame = childFrame(galaxyFrame, { id: `${GALAXY}/sys`, kind: 'system', offset: [0, 0, 0], unitPc: PC_PER_KM / 1000, radius: 1e16 });
      const starBody = bodyOf(targetSys, 'A')!;
      const cam = { ...defaultCamera(320, 180), mode: 'fly' as const, flyPos: [30 * starBody.radius, -15 * starBody.radius, 8 * starBody.radius] as [number, number, number], fovYDeg: 40 };
      const req = { address: GALAXY, time: surveyDate, nowS: 0, viewChanged: true, camera: cam, room: 0, frames: { scene: sysFrame, known: [galaxyFrame, sysFrame] }, debug: { system: 'star-life/petrova' } as never };
      const mockBody = { address: ADDRESS, place: { galaxy: GALAXY, star: [...STAR_PLACE] as [number, number, number, number, number], body: 'A' }, sphere: { id: 'A', position: [0, 0, 0] as [number, number, number], radiusM: starBody.radius, temperatureK: starBody.temperature }, system: sysFrame, distanceM: 35 * starBody.radius, ring: false };
      const eye = { seed: 1, address: GALAXY, time: surveyDate, camera: cam, frames: req.frames, at: { frame: sysFrame, cell: [0, 0, 0] as const, offset: [...cam.flyPos] as [number, number, number] }, sceneOffset: [0, 0, 0] as const, focalPx: 250 };
      world.begin?.(req as never);
      const l1 = world.levels({ request: req as never, camera: cam, bodies: null });
      [...l1['star-life']!.here(mockBody as never, eye as never)];
      await vi.waitFor(() => { expect(woke).toBeGreaterThan(0); });
      const scene = new FlatScene();
      world.begin?.(req as never);
      const l2 = world.levels({ request: req as never, camera: cam, bodies: null });
      const items = [...l2['star-life']!.here(mockBody as never, eye as never)];
      l2['star-life']!.flat(items[0]!, eye as never, scene, 15, 0);

      // Keep strand count small for fast unit test
      const spaceEntry = (scene.spaces[0] as StarLifeSpace).starLife![0]!;
      (spaceEntry as { record: typeof spaceEntry.record }).record = { ...spaceEntry.record, strandCount: 32 };

      const faults: string[] = [];
      const mockPass = {
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        draw: vi.fn(),
      } as unknown as GPURenderPassEncoder;
      const frame: FlatFrame = {
        scene,
        camera: cam,
        frames: req.frames,
        force: true,
        pass: mockPass,
        reading: { eye, faults } as unknown as FlatFrame['reading'],
      };
      expect(host.prepare(frame)).toBe(true);
      expect(events).toContain('compute:petrova light_strands');
      expect(events).toContain('render:petrova strands');
      expect(events).toContain('compute:petrova first');
      expect(events).toContain('compute:petrova light');
      expect(events).toContain('submit');
      expect(host.draw(frame)).toBe(true);
      expect(mockPass.draw).toHaveBeenCalledWith(3);
      expect(faults).toEqual([]);

      // LightScene contract: Petrova band emits line power + lamp; visible band emits zero line weight
      const pBands = petrovaBands(PETROVA_FILTER);
      expect(isPetrovaBand(pBands)).toBe(true);
      expect(isPetrovaBand(visibleBands)).toBe(false);
      const pCh = channelsOf(pBands);
      const vCh = channelsOf(visibleBands);
      if (!pCh.ok || !vCh.ok) throw Error('Channels failed');
      expect(petrovaBandWeights(pCh.value)[0]).toBeGreaterThan(0.5);
      expect(Math.max(...petrovaBandWeights(vCh.value))).toBe(0);

      const lightPetrova = new LightScene({ width: 320, height: 180, focalPx: 250 }, pBands, pCh.value);
      const gaveP = host.giveLight(frame, lightPetrova, pCh.value);
      expect(gaveP.ok).toBe(true);
      expect(lightPetrova.lamps.length).toBeGreaterThan(0);
      expect(lightPetrova.points.length).toBeGreaterThan(1);

      const lightVisible = new LightScene({ width: 320, height: 180, focalPx: 250 }, visibleBands, vCh.value);
      const gaveV = host.giveLight(frame, lightVisible, vCh.value);
      expect(gaveV.ok).toBe(true);
      expect(lightVisible.lamps.length).toBe(0);

      // Direct giveStarLifeLight returns inactive when imaginedEnabled is false
      const offRecord = { ...spaceEntry.record, face: { ...spaceEntry.record.face, suitability: { imaginedEnabled: false } } };
      const offAns = giveStarLifeLight(lightVisible, pCh.value, offRecord, cameraFrameInSpace(frame, scene.spaces[0]!), surveyDate);
      expect(offAns.ok && offAns.value.active).toBe(false);

      // GPU camera chain opens cleanly on mock device
      const chain = await openPetrovaGpuCameraChain(device, PETROVA_FILTER);
      expect(chain.ok).toBe(true);

      host.destroy();
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
      Object.defineProperty(globalThis, 'GPUBufferUsage', { value: prevBuf, configurable: true });
      Object.defineProperty(globalThis, 'GPUTextureUsage', { value: prevTex, configurable: true });
      Object.defineProperty(globalThis, 'GPUShaderStage', { value: prevStage, configurable: true });
    }
  });

  it('develops pink-red line and quiet cold continuum in shipped tone.wgsl + hue.wgsl, and subtracts continuum in lineOnly mode', () => {
    if (!nativeAvailable) return;
    const toneCode = petrovaShaders().tone;
    const runTone = (lineOnly: boolean) => {
      const uniform = new ArrayBuffer(64);
      const u = new Uint32Array(uniform);
      const f = new Float32Array(uniform);
      u[0] = 4; u[1] = 1; u[2] = lineOnly ? 1 : 0; u[3] = 0;
      f[4] = PETROVA_FILTER.exposure;
      f[5] = PETROVA_FILTER.hue.thin[0]; f[6] = PETROVA_FILTER.hue.thin[1]; f[7] = PETROVA_FILTER.hue.from;
      f[8] = PETROVA_FILTER.hue.thick[0]; f[9] = PETROVA_FILTER.hue.thick[1];
      f[10] = PETROVA_FILTER.rest[0]; f[11] = PETROVA_FILTER.rest[1]; f[12] = PETROVA_FILTER.rest[2];
      f[13] = PETROVA_FILTER.core; f[14] = PETROVA_FILTER.heat; f[15] = 1;
      // Pixel 0: pure line; Pixel 1: pure thermal continuum (equal on/off band); Pixel 2: line + continuum; Pixel 3: dark
      const rad = new Float32Array([
        2.5, 0.0, 0.0, 0.0,
        2.0, 2.0, 2.0, 0.0,
        4.5, 2.0, 2.0, 0.0,
        0.0, 0.0, 0.0, 0.0,
      ]);
      const meter = new Uint32Array(260);
      const screen = new Uint32Array(5);
      const out = new Uint32Array(drawNative(toneCode, [new Uint32Array(uniform), rad, meter, screen], [4, 1], 1).buffer);
      const px = (i: number) => {
        const w = out[1 + i]!;
        return [w & 255, (w >> 8) & 255, (w >> 16) & 255] as const;
      };
      return [px(0), px(1), px(2), px(3)] as const;
    };

    const full = runTone(false);
    // Pure line pixel: pink-red hue (R > B > G > 0, never amber or blue)
    expect(full[0][0]).toBeGreaterThan(full[0][2]);
    expect(full[0][2]).toBeGreaterThan(full[0][1]);
    expect(full[0][1]).toBeGreaterThan(0);
    // Pure continuum pixel has cold rest contribution in non-lineOnly mode
    expect(full[1][0] + full[1][1] + full[1][2]).toBeGreaterThan(0);
    // Dark pixel is black
    expect(full[3]).toEqual([0, 0, 0]);

    const only = runTone(true);
    // In lineOnly mode, pure thermal continuum subtracts completely to zero!
    expect(only[1]).toEqual([0, 0, 0]);
    // Line + continuum subtracts continuum and leaves the same pink line as pure line!
    expect(only[2]).toEqual(only[0]);
  });

  it('answers the petrova verb, doctor check, and star-life.petrova field for a seeded outbreak', async () => {
    const { take, how, surveyDate } = seededOutbreakVisit(1);
    const petrovaAns = await plug.verbs![0]!.answer({
      args: ['petrova', ADDRESS],
      flags: { radii: '40', lineOnly: '1' },
      seed: 1,
      how,
      moment: surveyDate,
      address: ADDRESS,
      take,
    });
    expect(petrovaAns.ok).toBe(true);
    if (petrovaAns.ok) {
      const val = petrovaAns.value as { wavelengthUm: number; lineOnly: boolean; level: string; arcPowerOutW: number };
      expect(val.wavelengthUm).toBeCloseTo(25.984, 3);
      expect(val.lineOnly).toBe(true);
      expect(val.level).toBe('seam-blend');
      expect(val.arcPowerOutW).toBeGreaterThan(0);
    }

    const doc = await plug.doctor?.();
    expect(doc?.state).toBe('healthy');

    const fields = await plug.fields!.open();
    const petrovaField = fields.find(f => f.id === 'star-life.petrova');
    expect(petrovaField?.unit).toBe('W');
    const sample = await petrovaField!.from!({ address: ADDRESS, moment: surveyDate }, take);
    expect(sample.ok).toBe(true);
    if (sample.ok) expect(Number(sample.value({ point: {} }))).toBeGreaterThan(0);

    const coverField = fields.find(f => f.id === 'star-life.cover');
    expect(coverField?.unit).toBe('% of surface');
    const coverSample = await coverField!.from!({ address: ADDRESS, moment: surveyDate }, take);
    expect(coverSample.ok).toBe(true);
    if (coverSample.ok) expect(Number(coverSample.value({ point: { dir: [1, 0, 0] } }))).toBeGreaterThan(0);
  });

  it('satisfies PFSS radial boundary condition B_tan(r = rss) = 0 in seededStarArcField', () => {
    const field = seededStarArcField({ starSeed: 42, magneticDipoleG: 4.8, spotCoverShare: 0.04 });
    const lines = new Lines(field);
    for (let i = 0; i < 24; i++) {
      const theta = (Math.PI * (i + 0.5)) / 24;
      const phi = i * 2.39996;
      const dir: [number, number, number] = [Math.sin(theta) * Math.cos(phi), Math.sin(theta) * Math.sin(phi), Math.cos(theta)];
      const pt: [number, number, number] = [dir[0] * field.rss, dir[1] * field.rss, dir[2] * field.rss];
      const b = lines.at(pt);
      const bLen = Math.hypot(b[0], b[1], b[2]);
      const bRad = b[0] * dir[0] + b[1] * dir[1] + b[2] * dir[2];
      const bTan = Math.hypot(b[0] - bRad * dir[0], b[1] - bRad * dir[1], b[2] - bRad * dir[2]);
      expect(bLen).toBeGreaterThan(0);
      expect(bTan / bLen).toBeLessThan(1e-5);
    }
  });

  it('resolves fallback galaxy address in starLifeWorld.drawView when scene.frame.parent is a non-catalogue root frame', async () => {
    const { take, how, surveyDate, targetSys } = seededOutbreakVisit(1);
    let woke = 0;
    const world = starLifeWorld({ seed: 1, how, mode: 'everywhere', take, cause: () => 1, wake: () => { woke++; } });
    const rootFrame: Frame = { id: 'root', kind: 'galaxy', parent: null, cell: [0, 0, 0], offset: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], unitPc: 1000, cellSize: 1, radius: 1e6 };
    const sysFrame = childFrame(rootFrame, { id: `${GALAXY}/sys-root`, kind: 'system', offset: [0, 0, 0], unitPc: PC_PER_KM / 1000, radius: 1e16 });
    const starBody = bodyOf(targetSys, 'A')!;
    const bodyScene = {
      frame: sysFrame,
      of: [...STAR_PLACE] as [number, number, number, number, number],
      spheres: [{ id: 'A', position: [0, 0, 0] as [number, number, number], radiusM: starBody.radius, temperatureK: starBody.temperature }],
      time: surveyDate,
    };
    const req = {
      address: GALAXY,
      time: surveyDate,
      nowS: 0,
      viewChanged: true,
      camera: defaultCamera(640, 360),
      room: 0,
      frames: { scene: rootFrame, known: [rootFrame, sysFrame] },
      debug: { system: 'star-life/petrova' } as never,
    };
    world.begin?.(req as never);
    world.levels({ request: req as never, camera: req.camera, bodies: bodyScene as never });
    const out1 = new FlatScene();
    world.drawView?.(out1, 'petrova', req as never);
    expect(world.late).toContain(ADDRESS);
    await vi.waitFor(() => { expect(woke).toBeGreaterThan(0); });
    const out2 = new FlatScene();
    world.begin?.(req as never);
    world.levels({ request: req as never, camera: req.camera, bodies: bodyScene as never });
    world.drawView?.(out2, 'petrova', req as never);
    expect((out2.spaces[0] as StarLifeSpace | undefined)?.starLife).toHaveLength(1);
    expect((out2.spaces[0] as StarLifeSpace).starLife![0]!.record.address).toBe(ADDRESS);
  });
});
