import { describe, expect, it } from 'vitest';
import { QUADRUPED_BASE } from '../../../../../src/makers/shared/motion/bases';
import { compileBody, type EnvironmentSpec } from '../../../../../src/makers/shared/motion/record';
import { makeWindField } from '../../../../../src/makers/shared/motion/wind';
import { PARTICLE_DESIGNS } from '../../../../../src/makers/shared/particles/designs';
import type { ParticleSourceRecord } from '../../../../../src/makers/shared/particles/types';
import { steps } from '../../../../../src/universe/time/clock';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';
import type { ClothSpec } from '../../../../../src/engine/simulate/motion/cloth';
import type { FallingPieceSpec } from '../../../../../src/engine/simulate/motion/pieces';
import type { WaterSurfaceSpec } from '../../../../../src/engine/simulate/motion/water';
import { ALL_MOTION_PASSES, type MotionScene } from '../../../../../src/engine/render/motion/contract';
import { buildBodyMesh } from '../../../../../src/engine/render/motion/mesh/builder';
import { wholePart } from '../../../helpers/whole-part';
import { openMotionHost, openMotionPass } from '../../../../../src/engine/render/motion/pass.gpu';
import motionRenderPlug from '../../../../../src/engine/render/motion/plug';
import { deformMotionReference, makeLookCamera } from '../../../../../src/engine/render/motion/reference';
import { valueOf } from '../../../names/value';

interface MockBuffer {
  readonly label: string;
  readonly size: number;
  readonly usage: number;
  readonly bytes: Uint8Array;
  destroyed: boolean;
  destroy(): void;
}

interface RecordedDispatch {
  readonly pipeline: string;
  readonly group: { readonly label: string; readonly buffers: readonly MockBuffer[] };
  readonly dynamicOffsets: readonly number[];
  readonly workgroups: readonly [number, number, number];
}

function makeMockGpuDevice(failShader = false) {
  const layouts: { label: string; entries: GPUBindGroupLayoutEntry[] }[] = [];
  const dispatches: RecordedDispatch[] = [];
  const buffers: MockBuffer[] = [];

  const globalObj = globalThis as unknown as Record<string, unknown>;
  globalObj.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
  globalObj.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128 };

  const device = {
    limits: {
      maxBufferSize: 128 << 20,
      maxStorageBufferBindingSize: 128 << 20,
      minUniformBufferOffsetAlignment: 256,
    },
    createShaderModule(desc: { label?: string; code: string }) {
      if (failShader) throw new Error('simulated shader rejection');
      return {
        label: desc.label ?? '',
        async getCompilationInfo() { return { messages: [] }; },
      };
    },
    createBindGroupLayout(desc: { label?: string; entries: GPUBindGroupLayoutEntry[] }) {
      const rec = { label: desc.label ?? '', entries: [...desc.entries] };
      layouts.push(rec);
      return rec;
    },
    createPipelineLayout(desc: { label?: string }) {
      return { label: desc.label ?? '' };
    },
    async createComputePipelineAsync(desc: { label?: string }) {
      return { label: desc.label ?? '' };
    },
    createBuffer(desc: { label?: string; size: number; usage: number }): MockBuffer {
      const buf: MockBuffer = {
        label: desc.label ?? '',
        size: desc.size,
        usage: desc.usage,
        bytes: new Uint8Array(desc.size),
        destroyed: false,
        destroy() { this.destroyed = true; },
      };
      buffers.push(buf);
      return buf;
    },
    createBindGroup(desc: { layout: { label: string }; entries: { binding: number; resource: { buffer: MockBuffer } }[] }) {
      return {
        label: desc.layout.label,
        buffers: desc.entries.map(e => e.resource.buffer),
      };
    },
    queue: {
      writeBuffer(buffer: MockBuffer, offset: number, data: ArrayBufferView) {
        const src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        buffer.bytes.set(src, offset);
      },
    },
    createCommandEncoder() {
      return {
        beginComputePass() {
          let pipe = '';
          let grp: RecordedDispatch['group'] | undefined;
          let dyn: readonly number[] = [];
          return {
            setPipeline(p: { label: string }) { pipe = p.label; },
            setBindGroup(_idx: number, g: RecordedDispatch['group'], offsets?: readonly number[]) {
              grp = g;
              dyn = offsets ? [...offsets] : [];
            },
            dispatchWorkgroups(x: number, y = 1, z = 1) {
              if (grp) dispatches.push({ pipeline: pipe, group: grp, dynamicOffsets: dyn, workgroups: [x, y, z] });
            },
            end() {},
          };
        },
      };
    },
  };
  return { device: device as unknown as GPUDevice, layouts, dispatches, buffers };
}

function makeMultiPassScene(): MotionScene {
  const moment = steps(4.2);
  const prevMoment = moment - steps(1 / 30);
  const wind = makeWindField({ speedMps: 9, yawRad: 0.2, roughness: 0.15, seed: 7 });
  const env: EnvironmentSpec = { gravityMps2: 9.81, airDensityKgM3: 1.225, groundHeightM: () => 0, windSpeedMps: 9, windYawRad: 0.2, seed: 7 };
  const body = valueOf(compileBody(QUADRUPED_BASE));
  const way = { kind: 'still' as const, atM: [0, 0] as [number, number], yawRad: 0 };
  const pose = poseBodyAt(body, way, env, moment, { wind });
  const geom = buildBodyMesh(body, { primary: [0.5, 0.4, 0.3], radialSides: 6, lengthRings: 2 });
  const cloth: ClothSpec = {
    id: 'c', originM: [1, 1, 1.5], widthM: 1.2, heightM: 0.8, cols: 6, rows: 4,
    yawRad: 0, pinMode: 'left', arealMassKgM2: 0.2, bendingStiffnessNm: 0.01, dampingRatio: 0.2, seed: 3,
  };
  const water: WaterSurfaceSpec = {
    id: 'w', originM: [0, 2, 0], widthM: 4, lengthM: 4, cols: 5, rows: 5,
    depthM: 3, windSpeedMps: 7, windYawRad: 0.2, fetchM: 200, gravityMps2: 9.81, seed: 5,
  };
  const stone: FallingPieceSpec = {
    id: 's', kind: 'stone', originM: [0.4, 0.4, 2], velocity0Mps: [1, 0, 0],
    radiusM: 0.2, restitution: 0.4, friction: 0.5, releaseMoment: moment - steps(0.5), seed: 9,
  };
  const design = PARTICLE_DESIGNS.ejecta!;
  const source: ParticleSourceRecord = {
    address: 'test/slice/ejecta', seed: 12, designId: design.id,
    epoch: moment - steps(0.3), durationS: 1, peakRatePerS: 40, activeRateShare: 0.8,
    originM: [0, 0, 1], fluidDensityKgM3: 1.225, gravityMps2: [0, 0, -9.81],
    parts: design.parts,
    wind: { referenceWindMps: wind.meanMps, gustAmplitudeMps: 1, roughnessLengthM: 0.05 },
    surface: { groundHeightAtOriginM: 0, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: null },
  };
  const cam = makeLookCamera([0, -5, 1.8], [0, 0.5, 1], 48, 32, 45);
  return {
    moment, prevMoment, camera: { now: cam, prev: cam, shutterS: 1 / 30 },
    lighting: { sunDir: [0.4, -0.3, 0.85], sunIrradianceWm2: [4, 4, 3.8], skyRadianceWm2Sr: [0.8, 1, 1.2], groundBounceWm2Sr: [0.3, 0.35, 0.25] },
    skinned: [{ id: 'b', vertices: geom.vertices, indices: geom.indices, jointsNow: pose.engineJoints, jointsPrev: pose.engineJoints, emitterId: 1 }],
    cloths: [{ spec: cloth, env, wind, albedo: [0.7, 0.2, 0.2], distanceM: 1 }],
    waters: [{ spec: water, albedo: [0.1, 0.3, 0.4], distanceM: 1 }],
    pieces: [{ spec: stone, env, wind, albedo: [0.4, 0.4, 0.4] }],
    particles: [{ source, distanceToCameraM: 5 }],
  };
}

describe('MotionPass multi-slice WebGPU uniform isolation', () => {
  it('assigns every deform and raster compute slice its own dynamic uniform offset without overwriting earlier slices', async () => {
    const { device, layouts, dispatches } = makeMockGpuDevice();
    const pass = valueOf(await openMotionPass(device));
    const scene = makeMultiPassScene();
    const budget = { maxVerticesPerSlice: 64, maxTilesPerSlice: 2, maxWorkPerSlice: 40, maxParticlesPerSlice: 8, guardMs: 100 };
    const deformed = valueOf(deformMotionReference(scene, ALL_MOTION_PASSES, budget));

    const deformLayout = layouts.find(l => l.label === 'Motion deform')!;
    const rasterLayout = layouts.find(l => l.label === 'Motion raster')!;
    expect(deformLayout.entries[0]!.buffer?.hasDynamicOffset).toBe(true);
    expect(rasterLayout.entries[0]!.buffer?.hasDynamicOffset).toBe(true);

    const encoder = device.createCommandEncoder();
    const counts = valueOf(pass.encodeDeformAndRaster(encoder, scene, deformed.packed, deformed.tiles));
    expect(counts.slices).toBe(dispatches.length);

    const deformDispatches = dispatches.filter(d => d.group.label === 'Motion deform');
    const rasterDispatches = dispatches.filter(d => d.group.label === 'Motion raster');
    expect(deformDispatches.length).toBeGreaterThan(5);
    expect(rasterDispatches.length).toBeGreaterThan(1);

    const seenDeformOffsets = new Set<number>();
    let skinnedTotal = 0;
    for (const d of deformDispatches) {
      expect(d.dynamicOffsets.length).toBe(1);
      const off = d.dynamicOffsets[0]!;
      expect(off % 256).toBe(0);
      expect(seenDeformOffsets.has(off)).toBe(false);
      seenDeformOffsets.add(off);
      const u32 = new Uint32Array(d.group.buffers[0]!.bytes.buffer, off, 12);
      const batch = u32[9]!;
      expect(batch).toBeGreaterThan(0);
      if (d.pipeline === 'Motion deform skinned') skinnedTotal += batch;
    }
    expect(skinnedTotal).toBe(deformed.packed.skinnedVertCount);

    const seenTiles = new Set<number>();
    for (const d of rasterDispatches) {
      expect(d.dynamicOffsets.length).toBe(1);
      const off = d.dynamicOffsets[0]!;
      const u32 = new Uint32Array(d.group.buffers[0]!.bytes.buffer, off, 8);
      const firstTile = u32[3]!;
      const tileBatch = u32[4]!;
      for (let t = 0; t < tileBatch; t++) seenTiles.add(firstTile + t);
    }
    expect(seenTiles.size).toBe(deformed.tiles.tileCount);
    pass.destroy();
  });

  it('opens MotionHost as the body host via plug.picture and reports shader failure as a fault value without throwing', async () => {
    expect(motionRenderPlug.picture?.host).toBe('body');
    const okMock = makeMockGpuDevice(false);
    const emptyTake = (async () => ({ ok: false, error: { kind: 'part-not-in-yet', what: 'light' } })) as never;
    const hostOk = await wholePart(await motionRenderPlug.picture!.open({ device: okMock.device, active: true } as never, emptyTake));
    expect(hostOk.name).toBe('body');
    hostOk.destroy();

    const badMock = makeMockGpuDevice(true);
    const hostBad = await openMotionHost({ device: badMock.device, active: true } as never);
    expect(hostBad.name).toBe('body');
    const faults: string[] = [];
    expect(hostBad.prepare({ reading: { faults } } as never)).toBe(false);
    expect(faults.length).toBe(1);
    hostBad.destroy();
  });
});
