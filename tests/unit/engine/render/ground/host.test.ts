import { describe, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { CELLS, STORE } from '../../../../../src/core/math/geometry/cube';
import type { Page } from '../../../../../src/makers/land/planet-sites/land/pack';
import { HEAD_WORDS, buildLocalAtlas, buildLocalQuadtreeAtlas, packSphereAtlas } from './bounds';
import {
  DEFAULT_EROSION,
  GROUND_DEBUG_VIEWS,
  buildAirTables,
  evalErosionFilter,
  groundBlitCode,
  groundConeCode,
  groundDoctorCheck,
  groundTraceCode,
  groundViewMode,
  groundWhyLines,
  groundWorldFromFaces,
  rockShareFromSlope,
  watchGroundChanges,
} from './index';
import { groundHostMessage, openGroundHost } from './host.gpu';
import { openGroundPicture } from './picture.gpu';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { PC_PER_KM, positionAt, type Frame } from '../../../../../src/core/physics/frames/coordinates';
import type { FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import type { Lease } from '../../../../../src/engine/render/gpu/lease.gpu';
import { findIceChaosPose, openPlanetSurfaceView } from './planet-bridge';
import { cameraFromPose, valleyWorld, worldRecordFromLand } from './worlds';
import type { Faces, Take } from '../../../../../src/universe/address/faces';

function makeMockDevice(maxBufferSize = 64 * 1024 * 1024) {
  const destroyed: string[] = [];
  const writes: { label: string; bytes: number }[] = [];
  const dispatches: number[] = [];
  const draws: number[] = [];
  const pipelines: string[] = [];

  const encoder = {
    beginComputePass: () => ({
      setPipeline: vi.fn(),
      setBindGroup: vi.fn(),
      dispatchWorkgroups: (x: number) => { dispatches.push(x); },
      end: vi.fn(),
    }),
    finish: vi.fn(() => ({})),
  } as unknown as GPUCommandEncoder;

  const device = {
    limits: { maxBufferSize, maxStorageBufferBindingSize: maxBufferSize },
    createShaderModule: vi.fn((desc: { label?: string; code: string }) => ({ label: desc.label ?? '' })),
    createComputePipelineAsync: vi.fn(async (desc: { compute: { entryPoint: string } }) => {
      pipelines.push(desc.compute.entryPoint);
      return { getBindGroupLayout: () => ({}) };
    }),
    createRenderPipelineAsync: vi.fn(async (desc: { label?: string; depthStencil?: { format: string } }) => {
      pipelines.push((desc.label ?? 'render') + (desc.depthStencil ? `:${desc.depthStencil.format}` : ''));
      return { getBindGroupLayout: () => ({}) };
    }),
    createBuffer: vi.fn((desc: { label?: string; size: number }) => ({
      label: desc.label ?? '',
      size: desc.size,
      destroy: () => { destroyed.push(desc.label ?? ''); },
    })),
    createBindGroup: vi.fn(() => ({})),
    createCommandEncoder: vi.fn(() => encoder),
    queue: {
      writeBuffer: vi.fn((buf: { label: string }, _offset: number, data: ArrayBufferView) => {
        writes.push({ label: buf.label, bytes: data.byteLength });
      }),
      submit: vi.fn(),
    },
  } as unknown as GPUDevice;

  const renderPass = {
    setPipeline: vi.fn(),
    setBindGroup: vi.fn(),
    draw: (n: number) => { draws.push(n); },
  } as unknown as GPURenderPassEncoder;

  return { device, encoder, renderPass, destroyed, writes, dispatches, draws, pipelines };
}

function mockFaces(overrides: Partial<Record<keyof Faces, unknown>> = {}): Take {
  return (async <F extends keyof Faces>(name: F) => {
    if (name in overrides) {
      const value = overrides[name];
      if (!value) return failed({ kind: 'not-in-yet', face: String(name), asker: 'ground-test' } as const);
      return succeeded(value as Faces[F]);
    }
    return failed({ kind: 'not-in-yet', face: String(name), asker: 'ground-test' } as const);
  }) as Take;
}

describe('GroundHost GPU pipeline, face integration, and diagnostic tools', () => {
  it('resolves cone, trace, and blit WGSL modules with no remaining #import markers', () => {
    for (const src of [groundConeCode(), groundTraceCode(), groundBlitCode()]) {
      expect(src.length).toBeGreaterThan(200);
      expect(src).not.toMatch(/^\/\/\s*#import/m);
    }
    expect(groundConeCode()).toContain('fn ground_cone_start');
    expect(groundTraceCode()).toContain('fn ground_trace');
    expect(groundBlitCode()).toContain('fn ground_blit_fs');
  });

  it('compiles pipelines, uploads pages, dispatches cone+trace+blit, reports limits, and destroys buffers', async () => {
    const prevBufferUsage = (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage;
    (globalThis as { GPUBufferUsage: Record<string, number> }).GPUBufferUsage = {
      UNIFORM: 0x40,
      STORAGE: 0x80,
      COPY_DST: 0x08,
      COPY_SRC: 0x04,
    };
    try {
      const mock = makeMockDevice();
      const opened = await openGroundHost(mock.device, 'bgra8unorm');
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      const host = opened.value;

      const { world, sample } = valleyWorld();
      const cam = cameraFromPose([0, 0, 10], [0, 1, 0], [0, 0, 1], 320, 200, 28);

      const beforeUpload = host.encodeTrace(mock.encoder, world, cam);
      expect(beforeUpload.ok).toBe(false);
      if (!beforeUpload.ok) expect(groundHostMessage(beforeUpload.error)).toContain('atlas');

      const atlas = buildLocalAtlas([{ originX: -50, originY: -50, spanM: 100 }], (x, y) => sample(x, y));
      const uploaded = host.uploadAtlas(atlas);
      expect(uploaded.ok).toBe(true);

      const sceneUploaded = host.uploadSceneData(new Float32Array(36));
      expect(sceneUploaded.ok).toBe(true);

      const traced = host.encodeTrace(mock.encoder, world, cam, { useConeStart: true, useSubBlocks: true, debugView: 'steps' });
      expect(traced.ok).toBe(true);
      expect(mock.dispatches).toEqual([Math.ceil((40 * 25) / 64), Math.ceil((320 * 200) / 64)]);

      const blitted = host.encodeBlit(mock.renderPass);
      expect(blitted.ok).toBe(true);
      expect(mock.draws).toEqual([3]);
      expect(host.frameSize).toEqual([320, 200]);
      expect(host.bytes).toBeGreaterThan(0);

      host.destroy();
      expect(mock.destroyed.length).toBe(10);

      const tiny = makeMockDevice(1024);
      const tinyHost = await openGroundHost(tiny.device, 'bgra8unorm');
      expect(tinyHost.ok).toBe(true);
      if (tinyHost.ok) {
        const failLimit = tinyHost.value.uploadAtlas(atlas);
        expect(failLimit.ok).toBe(false);
        if (!failLimit.ok) {
          expect(failLimit.error.kind).toBe('ground-limit');
          expect(groundHostMessage(failLimit.error)).toContain('limit');
        }
      }
    } finally {
      if (prevBufferUsage === undefined) delete (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage;
      else (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage = prevBufferUsage;
    }
  });

  it('refuses missing required faces honestly and builds physical records from face answers', async () => {
    const asked = { address: '1/0/0/0/0>1/0/0/0/1>A1', moment: 0n } as const;
    const spot = { direction: [0, 0, 1] as [number, number, number], cellM: 1 };
    const inputs = { seed: 42, radiusM: 6371000, gravityMS2: 9.81, globalLowM: -500, globalHighM: 4200, maxSteep: 2.5 };

    const missingMinerals = await groundWorldFromFaces(mockFaces(), asked, spot, inputs);
    expect(missingMinerals.ok).toBe(false);
    if (!missingMinerals.ok) expect(missingMinerals.error).toMatchObject({ kind: 'not-in-yet', face: 'minerals' });

    const mineralsFace = {
      of: async () => succeeded({
        bodyId: 'A1',
        radiusM: 6371000,
        at: () => succeeded({
          rock: 'limestone',
          rockId: 'limestone',
          why: 'carbonate basin',
          formation: { regime: 'wet-world', stratum: 'sediment', meltFraction: 0, crustAgeGyr: 2, excavatedDepthM: 0, weathering: 0.4, oxidation: 0.5, spaceWeathering: 0, iceCover: 0 },
          minerals: { quartz: 0.8 },
          ices: { shares: { waterIce: 0, co2Ice: 0, so2Ice: 0, nh3Ice: 0, ch4Ice: 0, coIce: 0, n2Ice: 0 }, totalShare: 0, dominantKind: 'none' },
          air: { pressurePa: 101325 },
          properties: { strengthRel: 0.8 },
          matter: { base: 'limestone', secondary: 'shale', coat: 'sandstone', coatShare: 0.9, grainM: 0.14, roughness: 0.72, iceShare: 0 },
        }),
      }),
    };

    const missingLight = await groundWorldFromFaces(mockFaces({ minerals: mineralsFace }), asked, spot, inputs);
    expect(missingLight.ok).toBe(false);
    if (!missingLight.ok) expect(missingLight.error).toMatchObject({ kind: 'not-in-yet', face: 'light' });

    const lightFace = {
      of: async () => succeeded({
        incident: () => succeeded({
          sun: [0.5, 0.5, 0.707],
          angularRadiusRad: 0.00465,
          directNmgy: [1.0, 0.92, 0.80],
          shadow: 1,
          skyNmgy: [0.18, 0.28, 0.52],
        }),
      }),
    };

    const climateFace = {
      of: async () => succeeded({
        forcing: { pressurePa: 101325, seaLevelKelvin: 292, airMolarMassKgMol: 0.02897 },
        at: () => succeeded({
          kelvin: 292,
          seaLevelKelvin: 292,
          dryness: 2.6,
          snowCover: 0,
          glacierIce: 0,
          windMS: [8, 6, 0],
          soilWetness: 0.08,
          annualRunoffMYr: 0.01,
          high: 0.2,
        }),
      }),
    };

    const watersFace = {
      of: async () => succeeded({
        at: () => succeeded({
          present: true,
          surfacePresent: true,
          stillLevelM: 2.5,
          flowSpeedMS: 1.8,
          iceCoverShare: 0,
        }),
      }),
    };

    const built = await groundWorldFromFaces(
      mockFaces({ minerals: mineralsFace, light: lightFace, climate: climateFace, waters: watersFace }),
      asked,
      spot,
      inputs,
    );
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.light.airScaleM).toBeGreaterThan(7500);
    expect(built.value.light.airScaleM).toBeLessThan(9500);
    expect(built.value.cover.duneShare).toBeGreaterThan(0.5);
    expect(built.value.cover.waterLevelM).toBeCloseTo(2.5, 3);
    expect(built.value.stones.roundness).toBeGreaterThan(0.6);
    expect(built.value.cover.turfCover).toBe(0);
    expect(built.value.rock.slotCut).toBeGreaterThan(0);

    let fired = 0;
    let notify: ((moved: readonly string[]) => void) | undefined;
    const changesFace = {
      of: async () => succeeded({ version: 1, records: [], value: () => undefined, tile: () => undefined }),
      moved: (hear: (moved: readonly string[]) => void) => { notify = hear; return () => { notify = undefined; }; },
    };
    const sub = await watchGroundChanges(mockFaces({ changes: changesFace }), asked.address, () => { fired++; });
    expect(sub.ok).toBe(true);
    notify?.(['2/0/0/0/0>1/0/0/0/1>B2']);
    expect(fired).toBe(0);
    notify?.([`${asked.address}>ground 0/4/2/3`]);
    expect(fired).toBe(1);
    if (sub.ok) sub.value();
  });

  it('packs spherical pages with 8x8 block bounds and provides diagnostic tools', () => {
    const texels = STORE * STORE;
    const page: Page = {
      midM: 100,
      names: [0, 0, 0, 0, 0],
      rest: new Float32Array(0),
      height: new Float32Array(texels * 2),
      share: new Uint8Array(texels * 4),
      state: new Uint8Array(texels * 4),
      cover: new Uint8Array(texels * 4),
      lowM: 90,
      highM: 120,
      steepest: 0.2,
      horizon: new Int8Array(0),
    };
    for (let y = 0; y < STORE; y++) {
      for (let x = 0; x < STORE; x++) {
        page.height[2 * (y * STORE + x)] = (x - CELLS / 2) * 0.25;
      }
    }
    const atlas = packSphereAtlas(6371000, [{ name: { ball: 0, face: 0, level: 0, i: 0, j: 0 }, page }]);
    expect(atlas.pageCount).toBe(1);
    expect(atlas.highM).toBeGreaterThan(atlas.lowM);

    expect(GROUND_DEBUG_VIEWS.length).toBe(7);
    expect(groundViewMode('ground-steps')).toBe('steps');
    expect(groundViewMode('unknown')).toBe('full');

    const { world } = valleyWorld();
    const counts = {
      totalRays: 1000,
      hitRays: 800,
      stoneHits: 120,
      meanSteps: 18.4,
      p50Steps: 15,
      p95Steps: 44,
      maxSteps: 80,
      meanConeSteps: 22.1,
      meanShadowSteps: 14.2,
      histogram: new Array(32).fill(0),
    };
    expect(groundWhyLines(world, counts).join('\n')).toContain('18.4 mean steps/ray');
    expect(groundDoctorCheck(null).state).toBe('late');
    expect(groundDoctorCheck(counts).state).toBe('healthy');
    expect(groundDoctorCheck({ ...counts, meanSteps: 48 }).state).toBe('broken');
  });

  it('applies R1 Johansen erosion deterministically, vanishes on flat ground, and carries sub-texel variance', () => {
    const flat = evalErosionFilter(120, 340, 0, 0, 2, DEFAULT_EROSION);
    expect(flat.deltaM).toBe(0);
    expect(flat.ridgeMask).toBe(0);

    const a = evalErosionFilter(120, 340, 0.45, -0.22, 2, DEFAULT_EROSION);
    const b = evalErosionFilter(120, 340, 0.45, -0.22, 2, DEFAULT_EROSION);
    expect(a).toEqual(b);

    let maxAbs = 0;
    for (let k = 0; k < 24; k++) {
      const s = evalErosionFilter(k * 37, k * 29, 0.55, 0.15, 2, DEFAULT_EROSION);
      maxAbs = Math.max(maxAbs, Math.abs(s.deltaM));
    }
    expect(maxAbs).toBeGreaterThan(2);

    const coarse = evalErosionFilter(120, 340, 0.55, 0.15, 80, DEFAULT_EROSION);
    expect(coarse.lostSlope2).toBeGreaterThan(0);
  });

  it('embeds R2 Golombek cover, R6 wet-film optical law, and R8 micro-glints in ground trace WGSL', () => {
    const trace = groundTraceCode();
    expect(trace).toContain('fn golombek_cover(');
    expect(trace).toContain('fn wet_film_albedo(');
    expect(trace).toContain('fn micro_glint(');
    expect(trace).toContain('fn read_height_bicubic(');
  });

  it('derives world records from physical land laws without kind-name switching', () => {
    const hot = worldRecordFromLand({ seed: 7, gravity: 5, oldestGyr: 0.5, made: 'lava' }, 4e6, [0, 0, 1], true);
    expect(hot.cover.lavaCover).toBeGreaterThan(0.5);
    const airless = worldRecordFromLand({ seed: 8, gravity: 1.6, oldestGyr: 4, made: 'moon' }, 1.7e6, [0, 0, 1], false);
    expect(airless.light.airlessHapke).toBe(true);
    expect(airless.hapkeSurge).toBeGreaterThan(1.0);
  });

  it('implements Host<FlatFrame> body pass in openGroundPicture, traces visible bodies, blits with depth32float, and reports missing faces', async () => {
    const prevBufferUsage = (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage;
    (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage = { UNIFORM: 1, STORAGE: 2, COPY_DST: 4, COPY_SRC: 8 };
    try {
      const mock = makeMockDevice();
      const bodyFrame: Frame = {
        id: 'body:A1', kind: 'body', parent: null, unitPc: PC_PER_KM, cellSize: 1000,
        cell: [0, 0, 0], offset: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], radius: 6371,
      };
      const camera = defaultCamera(160, 120);
      camera.mode = 'fly';
      camera.flyPos = [0, -14000, 0];
      const frames = { scene: bodyFrame, known: [bodyFrame] };
      const faults: string[] = [];
      let wakes = 0;

      const makeFrame = (address: string): FlatFrame => ({
        camera,
        frames,
        force: true,
        pass: mock.renderPass,
        surface: { wake: () => { wakes++; } } as unknown as FlatFrame['surface'],
        scene: {
          spaces: [{ frame: bodyFrame, cell: [0, 0, 0] }],
          patches: { words: new Uint32Array(0), stride: 8 },
        } as unknown as FlatFrame['scene'],
        reading: {
          eye: { address, time: 0n, camera, frames, at: positionAt(bodyFrame, [0, -14000, 0]), sceneOffset: [0, 0, 0], focalPx: 140 },
          asked: 1, choices: [], chosen: {}, late: [], coming: 0, faults, over: 0, bytes: 0, hostBytes: 0, drawn: false, allocatedRowBytes: 0,
          soil: { batches: [{ address, names: ['granite'], ranges: [{ first: 0, count: 6 }], firstPage: 0, pages: 1, vertices: 6, frame: 0 }], other: false },
          ms: { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 },
        },
      });

      const groundFace = {
        of: async () => succeeded({
          radiusM: 6371000,
          land: { seed: 42, gravity: 9.81, oldestGyr: 4 },
          at: () => succeeded({ heightM: 120, normal: [0, 0, 1], rockId: 'granite', looseM: 0.2 }),
        }),
      };
      const mineralsFace = {
        of: async () => succeeded({
          at: () => succeeded({
            rockId: 'granite',
            matter: { base: 'granite', secondary: 'basalt', coat: 'soil', coatShare: 0.3, roughness: 0.72, grainM: 0.14, iceShare: 0 },
            minerals: { quartz: 0.3 },
            properties: { strengthRel: 0.8 },
            formation: { stratum: 'igneous', meltFraction: 0, oxidation: 0.1 },
            air: { pressurePa: 101325 },
            ices: { shares: { waterIce: 0 } },
          }),
        }),
      };
      const lightFace = {
        of: async () => succeeded({
          incident: () => succeeded({ sun: [0.5, 0.5, 0.7], angularRadiusRad: 0.00465, directNmgy: [1, 1, 1], skyNmgy: [0.2, 0.3, 0.5] }),
        }),
      };

      const lease = { device: mock.device, active: true } as unknown as Lease;
      const picture = await openGroundPicture(lease, mockFaces({ ground: groundFace, minerals: mineralsFace, light: lightFace }), {
        canvasFormat: 'bgra8unorm',
        depthFormat: 'depth32float',
      });
      expect(picture.name).toBe('body');

      const addr = '10/273/448/247/0>8/12/3/0/17>A1';
      const first = picture.prepare(makeFrame(addr));
      expect(first).toBe(false);
      expect(picture.waiting).toBe(true);

      await new Promise(resolve => setTimeout(resolve, 25));
      expect(wakes).toBeGreaterThan(0);

      const second = picture.prepare(makeFrame(addr));
      expect(second).toBe(true);
      expect(mock.pipelines).toContain('ground-blit:depth32float');
      expect(mock.dispatches.length).toBeGreaterThanOrEqual(2);
      expect(picture.bytes).toBeGreaterThan(0);

      const drawn = picture.draw(makeFrame(addr));
      expect(drawn).toBe(true);
      expect(mock.draws).toEqual([3]);
      picture.destroy();
      expect(mock.destroyed.length).toBeGreaterThan(0);

      const brokenPicture = await openGroundPicture(lease, mockFaces({ ground: groundFace }), { canvasFormat: 'bgra8unorm' });
      const missingFaults: string[] = [];
      const missingFrame = makeFrame(addr);
      missingFrame.reading!.faults = missingFaults;
      brokenPicture.prepare(missingFrame);
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(brokenPicture.prepare(missingFrame)).toBe(false);
      expect(missingFaults.some(f => f.includes('Not in yet: minerals'))).toBe(true);
      brokenPicture.destroy();
    } finally {
      (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage = prevBufferUsage;
    }
  });

  it('masks sand dune slip faces out of rock cliffs, propagates child page bounds to parents, keeps ground evenSky invariant, and uses calibrated Planck glow', () => {
    expect(rockShareFromSlope(1.5, 0, 0.8)).toBe(0);
    expect(rockShareFromSlope(1.5, 0, 0.0)).toBeGreaterThan(0.95);
    expect(rockShareFromSlope(1.5, 1.0, 0.0)).toBeCloseTo(0.15, 2);

    const cam = cameraFromPose([0, 0, 120], [0, 1, -0.2], [0, 0, 1], 320, 200, 35);
    const atlas = buildLocalQuadtreeAtlas(-200, -100, 400, cam, (x, y) => {
      const dist = Math.hypot(x - 18.75, y - 43.75);
      return { heightM: dist < 4 ? 160 : 0 };
    }, { texelPx: 2.0, maxLevel: 4, maxPages: 40 });
    const headFloats = new Float32Array(atlas.heads.buffer);
    expect(headFloats[6]).toBeGreaterThanOrEqual(atlas.highM - 1e-3);
    expect(atlas.highM).toBeGreaterThan(100);
    for (let slot = 1; slot < atlas.pageCount; slot++) {
      const pSlot = atlas.heads[slot * HEAD_WORDS + 15]!;
      if (pSlot < atlas.pageCount) {
        expect(headFloats[pSlot * HEAD_WORDS + 6]!).toBeGreaterThanOrEqual(headFloats[slot * HEAD_WORDS + 6]! - 1e-4);
      }
    }

    const lowAir = buildAirTables({
      radiusM: 6.36e6, altM: 0, skyAltM: 2, groundAltM: 0,
      sunDir: [0.5, 0.5, 0.707], starFlux: [1, 1, 1],
      rayleighSea: [5.8e-6, 13.6e-6, 33.1e-6], airScaleM: 8000,
      hazeExtAtAlt: 6e-6, hazeScaleM: 1300, mieG: 0.78,
    });
    const highAir = buildAirTables({
      radiusM: 6.36e6, altM: 0, skyAltM: 10000, groundAltM: 0,
      sunDir: [0.5, 0.5, 0.707], starFlux: [1, 1, 1],
      rayleighSea: [5.8e-6, 13.6e-6, 33.1e-6], airScaleM: 8000,
      hazeExtAtAlt: 6e-6, hazeScaleM: 1300, mieG: 0.78,
    });
    expect(Math.abs(highAir.evenSky[2] / lowAir.evenSky[2] - 1)).toBeLessThan(0.15);

    expect(groundConeCode()).toContain('block_bound_cone_r(loc, r_cone)');
    expect(groundConeCode()).not.toContain('+ 0.005 * p_span');
    expect(groundTraceCode()).toContain('pack_rgba8_alpha(');
    expect(groundTraceCode()).toContain('if (page.rubble <= 0.005 || page.water_depth_m > 0.05) { return 0.0; }');
    expect(groundTraceCode()).toContain('return rad * 6.438e4;');
    expect(groundTraceCode()).toContain('fn pchip_1d(');
  });

  it('keeps adjacent planetary pages C1-continuous across shared edges and prunes off-frustum quadtree children', () => {
    const view = openPlanetSurfaceView(findIceChaosPose());
    const cellM = 4;
    const spanM = cellM * CELLS;
    const left = view.samplePage(-spanM, 0, cellM);
    const right = view.samplePage(0, 0, cellM);
    let maxEdgeDiffM = 0;
    for (let sy = 1; sy <= CELLS + 1; sy++) {
      for (let k = 0; k < 4; k++) {
        const hl = left[sy * STORE + (CELLS + k)]!.heightM;
        const hr = right[sy * STORE + k]!.heightM;
        const diff = Math.abs(hl - hr);
        if (diff > maxEdgeDiffM) maxEdgeDiffM = diff;
      }
    }
    expect(maxEdgeDiffM).toBeLessThan(1e-4);

    const cam = cameraFromPose([0, 0, 50], [0, 1, -0.1], [0, 0, 1], 480, 300, 35);
    const atlas = buildLocalQuadtreeAtlas(-4000, -4000, 8000, cam, () => ({ heightM: 0 }), {
      texelPx: 1.5,
      maxLevel: 6,
      maxPages: 60,
    });
    const headFloats = new Float32Array(atlas.heads.buffer);
    let farBehindCount = 0;
    let maxLevelReached = 0;
    for (let slot = 1; slot < atlas.pageCount; slot++) {
      const ho = slot * HEAD_WORDS;
      const lvl = atlas.heads[ho + 3]! & 255;
      if (lvl > maxLevelReached) maxLevelReached = lvl;
      const oy = headFloats[ho + 9]!;
      const span = headFloats[ho + 10]!;
      if (oy + span < -2 * span) farBehindCount++;
    }
    expect(farBehindCount).toBe(0);
    expect(maxLevelReached).toBeGreaterThanOrEqual(5);
  });
});
