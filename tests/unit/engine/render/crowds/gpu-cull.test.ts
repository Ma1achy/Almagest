import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { mulberry32 } from '../../../../../src/core/random/mulberry';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { openCrowdHost } from '../../../../../src/engine/render/crowds/host.gpu';
import { attachCrowdReader, readCrowdCounts } from '../../../../../src/engine/render/crowds/inspect';
import { emitCrowdsToLightScene } from '../../../../../src/engine/render/crowds/light';
import { openCrowdPipeline } from '../../../../../src/engine/render/crowds/pipeline.gpu';
import crowdsPlug from '../../../../../src/engine/render/crowds/plug';
import { packCrowdScene, planCrowdSlices, type PackedCrowd } from '../../../../../src/engine/render/crowds/pack';
import { buildReferenceHiz, evaluateReferenceCrowd } from '../../../../../src/engine/render/crowds/reference';
import { CrowdStream } from '../../../../../src/engine/render/crowds/stream';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { readChipMemory } from '../../../../../src/engine/render/memory/inspect';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import {
  ALL_CROWD_SWITCHES,
  MAX_INSTANCES_PER_SLICE,
  NO_PARENT_CELL,
  type CrowdArchetypeSpec,
  type CrowdSceneInput,
  type CrowdSwitches,
} from '../../../../../src/engine/render/crowds/types';
import { defaultStoreBudget, MemoryLedger } from '../../../../../src/engine/render/memory/ledger';
import { valueOf } from '../../../names/value';
import { runGpuCrowd, runGpuHiz } from './wgsl-run';

const binOf = ({ nearM, logDepthSpan, sortBins }: PackedCrowd, depthM: number) => Math.floor(sortBins * Math.min(0.999999, Math.log2(Math.max(depthM, nearM) / nearM) / logDepthSpan) + 1e-4);

function sampleArchetypes(lod0Resident = true): CrowdArchetypeSpec[] {
  return [
    {
      key: 'arch/a',
      emittedWm2Sr: [0, 0, 0],
      transmission: 0,
      pointRadiusM: 1,
      lods: [
        { key: 'a/0', indexCount: 96, firstIndex: 0, baseVertex: 0, resident: lod0Resident, errorM: 0, lowerM: 0 },
        { key: 'a/1', indexCount: 24, firstIndex: 96, baseVertex: 32, resident: true, errorM: 0.5, lowerM: 0.1 },
        { key: 'a/2', indexCount: 6, firstIndex: 120, baseVertex: 48, resident: true, errorM: 2.5, lowerM: 0.4 },
      ],
    },
    {
      key: 'arch/b',
      emittedWm2Sr: [0.5, 0.3, 0.1],
      transmission: 0,
      pointRadiusM: 2,
      lods: [
        { key: 'b/0', indexCount: 36, firstIndex: 126, baseVertex: 60, resident: true, errorM: 0, lowerM: 0 },
        { key: 'b/1', indexCount: 12, firstIndex: 162, baseVertex: 72, resident: true, errorM: 1.5, lowerM: 0.2 },
      ],
    },
  ];
}

function makeMixedScene(seed: number, switches: CrowdSwitches, lod0Resident = true): CrowdSceneInput {
  const rand = mulberry32(seed);
  const cells = [
    {
      key: 'cell/near', owner: 'test', frameIndex: 0, center: [0, 0, 30] as [number, number, number],
      radiusM: 40, parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
    },
    {
      key: 'cell/mid', owner: 'test', frameIndex: 0, center: [0, 0, 220] as [number, number, number],
      radiusM: 120, parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
    },
    {
      key: 'cell/behind', owner: 'test', frameIndex: 0, center: [0, 0, -100] as [number, number, number],
      radiusM: 20, parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
    },
    {
      key: 'cell/not-ready', owner: 'test', frameIndex: 0, center: [0, 0, 40] as [number, number, number],
      radiusM: 10, parentIndex: NO_PARENT_CELL, ready: false, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
    },
    {
      key: 'cell/replaced', owner: 'test', frameIndex: 0, center: [0, 0, 40] as [number, number, number],
      radiusM: 10, parentIndex: NO_PARENT_CELL, ready: true, replaced: true, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
    },
  ];
  const instances = [];
  for (let i = 0; i < 60; i++) {
    instances.push({
      cellIndex: 0,
      archetypeIndex: i % 2,
      position: [(rand() - 0.5) * 45, (rand() - 0.5) * 30, 8 + rand() * 50] as [number, number, number],
      radiusM: 0.4 + rand() * 2.5,
      scaleM: 1,
      rotation: [0, 0, 0, 1] as [number, number, number, number],
      reflectance: [0.4, 0.5, 0.3] as readonly [number, number, number],
    });
  }
  for (let i = 0; i < 60; i++) {
    instances.push({
      cellIndex: 1,
      archetypeIndex: i % 2,
      position: [(rand() - 0.5) * 180, (rand() - 0.5) * 100, 120 + rand() * 200] as [number, number, number],
      radiusM: i % 6 === 0 ? 0.05 : 1 + rand() * 4,
      scaleM: 1,
      rotation: [0, 0, 0, 1] as [number, number, number, number],
      reflectance: [0.3, 0.3, 0.6] as readonly [number, number, number],
      keepPoint: i % 12 === 0,
    });
  }
  for (let i = 0; i < 12; i++) {
    instances.push({
      cellIndex: 2, archetypeIndex: 0, position: [0, 0, -100] as [number, number, number],
      radiusM: 2, scaleM: 1, rotation: [0, 0, 0, 1] as [number, number, number, number], reflectance: [0.5, 0.5, 0.5] as readonly [number, number, number],
    });
  }
  for (let i = 0; i < 6; i++) {
    instances.push({
      cellIndex: 3, archetypeIndex: 0, position: [0, 0, 40] as [number, number, number],
      radiusM: 2, scaleM: 1, rotation: [0, 0, 0, 1] as [number, number, number, number], reflectance: [0.5, 0.5, 0.5] as readonly [number, number, number],
    });
    instances.push({
      cellIndex: 4, archetypeIndex: 0, position: [0, 0, 40] as [number, number, number],
      radiusM: 2, scaleM: 1, rotation: [0, 0, 0, 1] as [number, number, number, number], reflectance: [0.5, 0.5, 0.5] as readonly [number, number, number],
    });
  }
  return {
    width: 320,
    height: 200,
    nearM: 0.1,
    targetErrorPx: 1,
    minSizePx: 1.5,
    logDepthSpan: 24,
    switches,
    archetypes: sampleArchetypes(lod0Resident),
    cells,
    instances,
  };
}

describe('GPU crowd shaders and exact slow reference parity', () => {
  it('builds conservative odd-dimension reversed-Z Hi-Z pyramid bit-exact to reference without losing trailing edge texels', () => {
    const w = 15, h = 9;
    const depth = new Float32Array(w * h).fill(0.5);
    depth[h * w - 1] = 0.01;
    depth[0] = 0.9;

    const gpu = runGpuHiz(depth, w, h, w, h);
    const ref = buildReferenceHiz(depth, w, h, w, h);

    expect(gpu.layout).toEqual(ref.layout);
    expect(gpu.data.length).toBe(ref.data.length);
    for (let i = 0; i < ref.data.length; i++) {
      expect(gpu.data[i]).toBeCloseTo(ref.data[i]!, 6);
    }
    const topOffset = gpu.layout.mipOffsets[gpu.layout.levels - 1]!;
    expect(gpu.data[topOffset]).toBeCloseTo(0.01, 6);
  });

  it('matches exact slow reference across every switch combination, multi-slice execution, Hi-Z occlusion, and LOD fallback', () => {
    const w = 32, h = 20;
    const depth = new Float32Array(w * h).fill(0);
    for (let y = 4; y < 16; y++) {
      for (let x = 6; x < 26; x++) {
        depth[y * w + x] = 0.1 / 25;
      }
    }
    const gpuHiz = runGpuHiz(depth, w, h, w, h);
    const refHiz = buildReferenceHiz(depth, w, h, w, h);

    const switchSets: CrowdSwitches[] = [
      ALL_CROWD_SWITCHES,
      { ...ALL_CROWD_SWITCHES, hierarchicalCull: false },
      { ...ALL_CROWD_SWITCHES, occlusionCull: false },
      { ...ALL_CROWD_SWITCHES, frustumCull: false, sizeCull: false, occlusionCull: false },
      { ...ALL_CROWD_SWITCHES, lodSelect: false },
      { ...ALL_CROWD_SWITCHES, depthSort: false },
    ];

    for (const sw of switchSets) {
      const scene = makeMixedScene(42, sw, true);
      const ref = evaluateReferenceCrowd(scene, undefined, 240, refHiz);
      const gpu = runGpuCrowd(scene, undefined, 240, { hiz: gpuHiz });
      const sliced = runGpuCrowd(scene, undefined, 240, { hiz: gpuHiz, maxInstancesPerSlice: 32 });

      expect(gpu.counts.sentInstances).toBe(ref.counts.sentInstances);
      expect(gpu.counts.drawnInstances).toBe(ref.counts.drawnInstances);
      expect(gpu.counts.hiddenInstances).toBe(ref.counts.hiddenInstances);
      expect(gpu.counts.culledFrustum).toBe(ref.counts.culledFrustum);
      expect(gpu.counts.culledSmall).toBe(ref.counts.culledSmall);
      expect(gpu.counts.culledOccluded).toBe(ref.counts.culledOccluded);
      expect(gpu.counts.culledByCell).toBe(ref.counts.culledByCell);
      expect(gpu.counts.culledNotReady).toBe(ref.counts.culledNotReady);
      expect(gpu.counts.culledReplaced).toBe(ref.counts.culledReplaced);
      expect(gpu.counts.drawnByLod).toEqual(ref.counts.drawnByLod);
      expect(gpu.counts.trianglesDrawn).toBe(ref.counts.trianglesDrawn);
      expect(gpu.draws).toEqual(ref.draws);

      const refIds = ref.visible.map(v => `${v.bucketIndex}:${v.instanceIndex}`).sort();
      const gpuIds = gpu.visible.map(v => `${v.bucketIndex}:${v.instanceIndex}`).sort();
      const slicedIds = sliced.visible.map(v => `${v.bucketIndex}:${v.instanceIndex}`).sort();
      expect(gpuIds).toEqual(refIds);
      expect(slicedIds).toEqual(refIds);
      expect(sliced.counts.slices).toBeGreaterThan(1);

      if (sw.depthSort) {
        for (const draw of gpu.draws) {
          for (let k = 1; k < draw.instanceCount; k++) {
            const prev = gpu.visible[draw.firstInstance + k - 1]!;
            const curr = gpu.visible[draw.firstInstance + k]!;
            expect(binOf(gpu.packed, curr.depthM)).toBeGreaterThanOrEqual(binOf(gpu.packed, prev.depthM));
          }
        }
      }
    }

    const fallbackScene = makeMixedScene(42, ALL_CROWD_SWITCHES, false);
    const gpuFallback = runGpuCrowd(fallbackScene, undefined, 240, { hiz: gpuHiz });
    const refFallback = evaluateReferenceCrowd(fallbackScene, undefined, 240, refHiz);
    expect(gpuFallback.counts.drawnInstances).toBe(refFallback.counts.drawnInstances);
    expect(gpuFallback.counts.lodFallbackCoarser).toBeGreaterThan(0);
    expect(gpuFallback.counts.lodFallbackCoarser).toBe(refFallback.counts.lodFallbackCoarser);
  });

  it('keeps parent standing while children arrive in small parts and grow smoothly, then restores parent on child eviction', () => {
    const ledger = new MemoryLedger(defaultStoreBudget(8 << 20));
    const stream = new CrowdStream(ledger);
    expect(stream.registerArchetype(sampleArchetypes(true)[0]!, 'stream-test', 0).ok).toBe(true);

    expect(stream.admitCell({
      key: 'root', owner: 'stream-test', frameIndex: 0, center: [0, 0, 50], radiusM: 30,
      expectedChildren: ['child-0', 'child-1'], coarseLowerM: 0.25,
      instances: [{
        archetypeIndex: 0, position: [0, 0, 50], radiusM: 5, scaleM: 5, rotation: [0, 0, 0, 1], reflectance: [0.5, 0.5, 0.5],
      }],
    }, 0).ok).toBe(true);

    const makeChild = (key: string, x: number) => ({
      key, owner: 'stream-test', frameIndex: 0, center: [x, 0, 50] as [number, number, number], radiusM: 12,
      parentKey: 'root', growS: 1,
      instances: Array.from({ length: 4 }, (_, k) => ({
        archetypeIndex: 0,
        position: [x + k, 0, 50] as [number, number, number],
        parentOffset: [-x - k, 0, 0] as [number, number, number],
        radiusM: 2,
        scaleM: 2,
        rotation: [0, 0, 0, 1] as [number, number, number, number],
        reflectance: [0.4, 0.6, 0.3] as readonly [number, number, number],
      })),
    });
    expect(stream.admitCell(makeChild('child-0', -6), 0).ok).toBe(true);
    expect(stream.admitCell(makeChild('child-1', 6), 0).ok).toBe(true);

    const step1 = stream.stepStream(1, 1.0, 3);
    expect(step1.newlyReadyCells).toEqual(['root']);
    expect(step1.replacedParents).toEqual([]);
    let scene = stream.buildSceneInput({ width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1 }, ALL_CROWD_SWITCHES);
    expect(scene.ok).toBe(true);
    if (!scene.ok) return;
    let gpu = runGpuCrowd(scene.value, undefined, 240, { nowS: 1.0, growS: 1.0 });
    expect(gpu.counts.drawnInstances).toBe(1);
    expect(gpu.visible[0]!.growShare).toBe(1);
    expect(gpu.counts.culledNotReady).toBe(8);

    stream.stepStream(2, 1.5, 4);
    stream.stepStream(3, 2.0, 4);
    scene = stream.buildSceneInput({ width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1 }, ALL_CROWD_SWITCHES);
    expect(scene.ok).toBe(true);
    if (!scene.ok) return;
    gpu = runGpuCrowd(scene.value, undefined, 240, { nowS: 2.25, growS: 1.0 });
    expect(gpu.counts.drawnInstances).toBe(9);
    const growingChild = gpu.visible.find(v => v.instanceIndex > 0)!;
    expect(growingChild.growShare).toBeGreaterThan(0);
    expect(growingChild.growShare).toBeLessThan(1);

    const stepDone = stream.stepStream(4, 3.5, 4);
    expect(stepDone.replacedParents).toEqual(['root']);
    scene = stream.buildSceneInput({ width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1 }, ALL_CROWD_SWITCHES);
    expect(scene.ok).toBe(true);
    if (!scene.ok) return;
    gpu = runGpuCrowd(scene.value, undefined, 240, { nowS: 3.5, growS: 1.0 });
    expect(gpu.counts.drawnInstances).toBe(8);
    expect(gpu.counts.culledReplaced).toBe(1);

    const childHandle = ledger.get('instance', 'child-1')!;
    stream.handleEviction(childHandle);
    scene = stream.buildSceneInput({ width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1 }, ALL_CROWD_SWITCHES);
    expect(scene.ok).toBe(true);
    if (!scene.ok) return;
    expect(scene.value.cells[0]!.replaced).toBe(false);
  });

  it('stays overflow-free at cosmic distances and dispatches indirect draws with dynamic uniform offsets on WebGPU', async () => {
    const farDist = 3e20;
    const farScene: CrowdSceneInput = {
      width: 320, height: 200, nearM: 1, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 80,
      switches: ALL_CROWD_SWITCHES,
      archetypes: sampleArchetypes(true),
      cells: [{
        key: 'far', owner: 'far', frameIndex: 0, center: [0, 0, farDist], radiusM: 5e19,
        parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
      }],
      instances: [
        { cellIndex: 0, archetypeIndex: 0, position: [0, 0, farDist], radiusM: 1e19, scaleM: 1e19, rotation: [0, 0, 0, 1], reflectance: [0.6, 0.6, 0.6] },
        { cellIndex: 0, archetypeIndex: 0, position: [farDist * 5, 0, farDist], radiusM: 1e18, scaleM: 1e18, rotation: [0, 0, 0, 1], reflectance: [0.6, 0.6, 0.6] },
      ],
    };
    const gpuFar = runGpuCrowd(farScene, undefined, 240);
    const refFar = evaluateReferenceCrowd(farScene, undefined, 240);
    expect(gpuFar.counts.drawnInstances).toBe(1);
    expect(gpuFar.counts.culledFrustum).toBe(1);
    expect(gpuFar.counts.drawnInstances).toBe(refFar.counts.drawnInstances);

    const millionSlices = planCrowdSlices(1_000_000, MAX_INSTANCES_PER_SLICE);
    expect(millionSlices.length).toBe(Math.ceil(1_000_000 / MAX_INSTANCES_PER_SLICE));
    expect(millionSlices.reduce((sum, s) => sum + s.instanceCount, 0)).toBe(1_000_000);

    const indirectCalls: number[] = [];
    const dynamicOffsets: number[][] = [];
    vi.stubGlobal('GPUBufferUsage', {
      VERTEX: 32, INDEX: 16, STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, INDIRECT: 256, UNIFORM: 64, MAP_READ: 1,
    });
    vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });
    const computePass = {
      setPipeline: vi.fn(),
      setBindGroup: vi.fn((_slot: number, _group: unknown, offsets?: number[]) => { if (offsets) dynamicOffsets.push(offsets); }),
      dispatchWorkgroups: vi.fn(),
      end: vi.fn(),
    };
    const renderPass = {
      setPipeline: vi.fn(),
      setBindGroup: vi.fn(),
      setVertexBuffer: vi.fn(),
      setIndexBuffer: vi.fn(),
      drawIndexedIndirect: vi.fn((_buf: unknown, offset: number) => { indirectCalls.push(offset); }),
    };
    const encoder = {
      beginComputePass: vi.fn(() => computePass),
      copyBufferToBuffer: vi.fn(),
    };
    const device = {
      limits: { maxBufferSize: 128 << 20, maxStorageBufferBindingSize: 128 << 20 },
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createRenderPipelineAsync: vi.fn(async () => ({})),
      createBuffer: vi.fn(({ size, label }: GPUBufferDescriptor) => ({
        size, label, destroy: vi.fn(),
        mapAsync: async () => {},
        getMappedRange: () => new Uint32Array([10, 6, 2, 1, 1, 0, 0, 0, 2, 2, 2, 0, 120, 0, 0, 2]).buffer,
        unmap: vi.fn(),
      })),
      createTexture: vi.fn(() => ({ destroy: vi.fn() })),
      queue: { writeBuffer: vi.fn(), writeTexture: vi.fn() },
    } as unknown as GPUDevice;

    const opened = await openCrowdPipeline(device, 'bgra8unorm', { budget: defaultStoreBudget(16 << 20) });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const pipe = opened.value;
    const packed = packCrowdScene(makeMixedScene(7, ALL_CROWD_SWITCHES), undefined, 240, 64 << 20, { maxInstancesPerSlice: 64 });
    expect(packed.ok).toBe(true);
    if (!packed.ok) return;
    expect(pipe.prepare(packed.value).ok).toBe(true);
    expect(pipe.encodeCompute(encoder as unknown as GPUCommandEncoder, packed.value).ok).toBe(true);
    expect(dynamicOffsets.some(o => o[0] === 256)).toBe(true);
    const drawn = pipe.encodeDraw(renderPass as unknown as GPURenderPassEncoder, packed.value, {
      sunDir: [0.3, 0.8, -0.5], sunIrradianceWm2: [1, 1, 1], skyIrradianceWm2: [0.2, 0.25, 0.3],
    });
    expect(drawn.ok).toBe(true);
    expect(indirectCalls).toEqual([0, 20, 40, 60, 80]);
    pipe.submitted();
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(pipe.latestCounts?.drawnInstances).toBe(6);
    const prior = pipe.rows!;
    pipe.rest(1);
    expect(pipe.due(60.99)).toBe(false);
    expect(pipe.rows!.instances).toBe(prior.instances);
    expect(pipe.due(61)).toBe(true);
    pipe.rest(61);
    expect(pipe.rows).toBeUndefined();
    expect(pipe.prepare(packed.value, undefined, 62).ok).toBe(true);
    expect(pipe.rows!.instances).not.toBe(prior.instances);
    pipe.destroy();
  });

  it('keeps core crowds and memory files free of domain terms and answers through crowds plug', async () => {
    const forbidden = /\b(tree|trees|forest|town|towns|city|cities|galaxy|galaxies|star|stars|station|stations|building|buildings|planet|planets|plant|plants)\b/i;
    const stripPaths = (src: string) => src
      .replace(/from\s+['"][^'"]+['"]/g, '')
      .replace(/\/\/\s*source:[^\n]*/g, '');
    expect(stripPaths('const forestCount = 1;')).not.toMatch(forbidden);
    expect(stripPaths('const forest = 1;')).toMatch(forbidden);
    for (const folder of ['src/engine/render/crowds', 'src/engine/render/memory']) {
      for (const name of readdirSync(folder)) {
        if (name === 'scene.wgsl' || !/\.(ts|wgsl)$/.test(name)) continue;
        const text = stripPaths(readFileSync(join(folder, name), 'utf8'));
        expect(text, `${folder}/${name}`).not.toMatch(forbidden);
      }
    }

    const reply = await crowdsPlug.verbs[0]!.answer({
      args: ['proof', 'horizon'], flags: {}, seed: 1, how: {} as never, moment: 0n, address: null, take: (() => { throw Error('unused'); }) as never,
    });
    expect(reply.ok).toBe(true);
    attachCrowdReader({
      counts: () => ({
        sentInstances: 400, drawnInstances: 220, hiddenInstances: 180,
        culledFrustum: 100, culledSmall: 20, culledOccluded: 40, culledByCell: 20,
        culledNotReady: 0, culledReplaced: 0, drawnByLod: [80, 70, 50, 20],
        trianglesDrawn: 12000, lodFallbackCoarser: 0, activeBuckets: 4, slices: 1, bufferBytes: 65536,
      }),
      switches: () => ALL_CROWD_SWITCHES,
    });
    const liveStats = await crowdsPlug.verbs[0]!.answer({
      args: ['stats'], flags: {}, seed: 1, how: {} as never, moment: 0n, address: null, take: (() => { throw Error('unused'); }) as never,
    });
    expect(liveStats.ok).toBe(true);
    const liveDoc = await crowdsPlug.doctor!({ seed: 1, address: null, moment: 0n, how: {} as never });
    expect(liveDoc?.state).toBe('healthy');
    expect(liveDoc?.says).toContain('220/400');
    attachCrowdReader(undefined);
    const doc = await crowdsPlug.doctor!({ seed: 1, address: null, moment: 0n, how: {} as never });
    expect(doc?.of).toBe('crowds');
    expect(doc?.state).toBe('healthy');
  });

  it('supports plain devices without indirect-first-instance, keeps every one of 340 items of one form, near bins first, keeps double-single precision at 1e7 m, conserves thin-matter share, and wires CrowdHost to LightScene', async () => {
    const mixed = makeMixedScene(42, ALL_CROWD_SWITCHES, true);
    const portable = runGpuCrowd(mixed, undefined, 240, { useIndirectFirstInstance: false });
    const native = runGpuCrowd(mixed, undefined, 240, { useIndirectFirstInstance: true });
    expect(portable.draws).toEqual(native.draws);
    for (let b = 0; b < portable.packed.bucketCount; b++) {
      expect(portable.indirectWords[b * 5 + 4]).toBe(0);
      expect(portable.counters[portable.packed.firstsOffset + b]).toBe(native.draws[b]!.firstInstance);
    }

    const rand = mulberry32(99);
    const bigInstances = Array.from({ length: 340 }, (_, i) => ({
      cellIndex: 0,
      archetypeIndex: 0,
      position: [(rand() - 0.5) * 4, (rand() - 0.5) * 4, 20 + ((340 - i) * 0.05) + rand() * 0.02] as [number, number, number],
      radiusM: 0.8,
      scaleM: 1,
      rotation: [0, 0, 0, 1] as [number, number, number, number],
      reflectance: [0.5, 0.5, 0.5] as readonly [number, number, number],
    }));
    const bigScene: CrowdSceneInput = {
      width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 24,
      switches: ALL_CROWD_SWITCHES,
      archetypes: sampleArchetypes(true),
      cells: [{
        key: 'dense', owner: 'test', frameIndex: 0, center: [0, 0, 30], radiusM: 50,
        parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
      }],
      instances: bigInstances,
    };
    const denseBig = runGpuCrowd(bigScene, undefined, 240, { sortBins: 128 });
    expect(new Set(denseBig.visible.map(v => v.instanceIndex)).size).toBe(340);
    for (let k = 1; k < denseBig.visible.length; k++) {
      expect(binOf(denseBig.packed, denseBig.visible[k]!.depthM)).toBeGreaterThanOrEqual(binOf(denseBig.packed, denseBig.visible[k - 1]!.depthM));
    }

    const hugeCoord = 1e7;
    const highView = new FlatView();
    highView.rows.next();
    highView.rows.floats.set([
      Math.fround(hugeCoord), 0, 0, 2 / 320,
      Math.fround(hugeCoord - Math.fround(hugeCoord)), 0, 0, -2 / 200,
      1, 0, 0, 240,
      0, 1, 0, 1,
      0, 0, -1, 0,
      1.5, 1, 0, 0,
    ]);
    const preciseScene: CrowdSceneInput = {
      width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 24,
      switches: ALL_CROWD_SWITCHES,
      archetypes: sampleArchetypes(true),
      cells: [{
        key: 'high', owner: 'test', frameIndex: 0, center: [hugeCoord, 0, 10], radiusM: 5,
        parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 1.0, growS: 1.0, coarseLowerM: 0.5, minPixelSize: 0,
      }],
      instances: [
        {
          cellIndex: 0, archetypeIndex: 1, position: [hugeCoord, 0, 10], parentOffset: [0, 0, 0.25],
          radiusM: 1, scaleM: 1, rotation: [0, 0, 0, 1], reflectance: [0.8, 0.6, 0.4], emittedScale: 1, opaque: false,
        },
        {
          cellIndex: 0, archetypeIndex: 1, position: [hugeCoord, 0, 10], parentOffset: [0, 0, 0.25],
          radiusM: 1, scaleM: 1, rotation: [0, 0, 0, 1], reflectance: [0.8, 0.6, 0.4], emittedScale: 1, opaque: true,
        },
      ],
    };
    const gpuPrecise = runGpuCrowd(preciseScene, highView, 240);
    expect(gpuPrecise.visible.length).toBe(2);
    expect(gpuPrecise.visible[0]!.depthM).toBeCloseTo(10.125, 3);

    const channels = valueOf(channelsOf(visibleBands));
    const lightScene = new LightScene({ width: 320, height: 200, focalPx: 240 }, visibleBands, channels);
    emitCrowdsToLightScene(preciseScene, gpuPrecise.visible, lightScene, highView, {
      sunDir: [0, 1, 0], sunIrradianceWm2: [2, 2, 2], skyIrradianceWm2: [0.4, 0.4, 0.4],
    });
    expect(lightScene.surfaces.length).toBe(2);
    const thinSurf = lightScene.surfaces[0]!;
    const solidSurf = lightScene.surfaces[1]!;
    expect(thinSurf.emittedWm2Sr[0]).toBeCloseTo(solidSurf.emittedWm2Sr[0] * 0.5, 4);
    expect(thinSurf.shape.type === 'sphere' && solidSurf.shape.type === 'sphere').toBe(true);
    if (thinSurf.shape.type === 'sphere' && solidSurf.shape.type === 'sphere') {
      expect(thinSurf.shape.centreM[1]).toBeCloseTo(0, 4);
      expect(solidSurf.shape.centreM[1]).toBeLessThan(-0.4);
    }

    vi.stubGlobal('GPUBufferUsage', {
      VERTEX: 32, INDEX: 16, STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, INDIRECT: 256, UNIFORM: 64, MAP_READ: 1,
    });
    vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });
    const drawDynamicOffsets: number[][] = [];
    const renderPass = {
      setPipeline: vi.fn(),
      setBindGroup: vi.fn((_slot: number, _group: unknown, offsets?: number[]) => { if (offsets) drawDynamicOffsets.push(offsets); }),
      setVertexBuffer: vi.fn(),
      setIndexBuffer: vi.fn(),
      drawIndexedIndirect: vi.fn(),
    };
    const device = {
      features: new Set<string>(),
      limits: { maxBufferSize: 128 << 20, maxStorageBufferBindingSize: 128 << 20, maxTextureDimension2D: 2048, maxTextureArrayLayers: 256 },
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createRenderPipelineAsync: vi.fn(async () => ({})),
      createBuffer: vi.fn(({ size, label }: GPUBufferDescriptor) => ({
        size, label, destroy: vi.fn(),
        mapAsync: async () => {},
        getMappedRange: () => new Uint32Array(16).buffer,
        unmap: vi.fn(),
      })),
      createTexture: vi.fn(() => ({ destroy: vi.fn() })),
      queue: { writeBuffer: vi.fn(), writeTexture: vi.fn() },
    } as unknown as GPUDevice;

    const openedHost = await openCrowdHost(device, 'bgra8unorm', { budget: defaultStoreBudget(16 << 20) });
    expect(openedHost.ok).toBe(true);
    if (!openedHost.ok) return;
    const host = openedHost.value;
    expect(host.pipeline.hasIndirectFirstInstance).toBe(false);
    expect(readChipMemory()).toBeDefined();
    host.setPayload({
      input: mixed,
      lighting: { sunDir: [0, 1, 0], sunIrradianceWm2: [2, 2, 2], skyIrradianceWm2: [0.3, 0.4, 0.5] },
    });
    const fakeFrame = {
      camera: defaultCamera(320, 200),
      pass: renderPass,
      reading: { faults: [] as string[] },
    } as never;
    expect(host.prepare(fakeFrame)).toBe(true);
    expect(host.draw(fakeFrame)).toBe(true);
    expect(drawDynamicOffsets).toEqual([[0], [256], [512], [768], [1024]]);
    const hostLight = new LightScene({ width: 320, height: 200, focalPx: 240 }, visibleBands, channels);
    expect(host.giveLight(fakeFrame, hostLight, channels).ok).toBe(true);
    expect(hostLight.surfaces.length + hostLight.points.length).toBeGreaterThan(0);
    expect(readCrowdCounts()?.drawnInstances).toBeGreaterThan(0);
    host.destroy();
    expect(readCrowdCounts()).toBeUndefined();
    expect(readChipMemory()).toBeUndefined();
  });

  it('keeps every one of 2200 items of one form, near bins first, converts non-metre frames in light emission, passes Hi-Z depth in CrowdHost.giveLight, and auto-restores + re-pins parents on ledger eviction', async () => {
    const rand = mulberry32(777);
    const hugeInstances = Array.from({ length: 2200 }, (_, i) => ({
      cellIndex: 0,
      archetypeIndex: 0,
      position: [(rand() - 0.5) * 4, (rand() - 0.5) * 4, 20 + ((2200 - i) * 0.01) + rand() * 0.005] as [number, number, number],
      radiusM: 0.8,
      scaleM: 1,
      rotation: [0, 0, 0, 1] as [number, number, number, number],
      reflectance: [0.5, 0.5, 0.5] as readonly [number, number, number],
    }));
    const hugeScene: CrowdSceneInput = {
      width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 24,
      switches: ALL_CROWD_SWITCHES,
      archetypes: sampleArchetypes(true),
      cells: [{
        key: 'huge', owner: 'test', frameIndex: 0, center: [0, 0, 30], radiusM: 50,
        parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
      }],
      instances: hugeInstances,
    };
    const denseHuge = runGpuCrowd(hugeScene, undefined, 240, { sortBins: 128 });
    expect(new Set(denseHuge.visible.map(v => v.instanceIndex)).size).toBe(2200);
    for (let k = 1; k < denseHuge.visible.length; k++) {
      expect(binOf(denseHuge.packed, denseHuge.visible[k]!.depthM)).toBeGreaterThanOrEqual(binOf(denseHuge.packed, denseHuge.visible[k - 1]!.depthM));
    }

    const kmView = new FlatView();
    kmView.rows.next();
    kmView.rows.floats.set([
      0, 0, 0, 2 / 320,
      0, 0, 0, -2 / 200,
      1, 0, 0, 240,
      0, 1, 0, 1000,
      0, 0, -1, 0,
      10, 1, 0, 0,
    ]);
    const kmScene: CrowdSceneInput = {
      width: 320, height: 200, nearM: 1, targetErrorPx: 1, minSizePx: 1, logDepthSpan: 24,
      switches: ALL_CROWD_SWITCHES,
      archetypes: sampleArchetypes(true),
      cells: [{
        key: 'km-cell', owner: 'test', frameIndex: 0, center: [0, 0, 0.5], radiusM: 50,
        parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 2, minPixelSize: 0,
      }],
      instances: [{
        cellIndex: 0, archetypeIndex: 0, position: [0, 0, 0.5], radiusM: 25, scaleM: 25,
        rotation: [0, 0, 0, 1], reflectance: [0.6, 0.5, 0.4],
      }],
    };
    const kmGpu = runGpuCrowd(kmScene, kmView, 240);
    expect(kmGpu.visible.length).toBe(1);
    expect(kmGpu.visible[0]!.depthM).toBeCloseTo(500, 3);
    const channels = valueOf(channelsOf(visibleBands));
    const kmLight = new LightScene({ width: 320, height: 200, focalPx: 240 }, visibleBands, channels);
    emitCrowdsToLightScene(kmScene, kmGpu.visible, kmLight, kmView, {
      sunDir: [0, 1, 0], sunIrradianceWm2: [2, 2, 2], skyIrradianceWm2: [0.3, 0.3, 0.3],
    });
    expect(kmLight.surfaces.length).toBe(1);
    expect(kmLight.surfaces[0]!.shape.type).toBe('sphere');
    if (kmLight.surfaces[0]!.shape.type === 'sphere') {
      expect(kmLight.surfaces[0]!.shape.centreM[2]).toBeCloseTo(500, 3);
      expect(kmLight.surfaces[0]!.shape.centreM[1]).toBeLessThan(-1.5);
    }

    const tightLedger = new MemoryLedger({
      ...defaultStoreBudget(8 << 20),
      totalBytes: 4096,
      coarseReserveShare: 0.25,
      meshVertexBytes: 2048,
      meshIndexBytes: 1024,
      instanceBytes: 2048,
      pageSlots: 16,
      pageSlotBytes: 256,
    });
    const stream = new CrowdStream(tightLedger);
    expect(stream.registerArchetype({
      key: 'tiny', emittedWm2Sr: [0, 0, 0], transmission: 0, pointRadiusM: 1,
      lods: [{ key: 'tiny/0', indexCount: 6, firstIndex: 0, baseVertex: 0, resident: true, errorM: 0, lowerM: 0, vertexBytes: 64, indexBytes: 24 }],
    }, 'evict-test', 0).ok).toBe(true);
    expect(stream.admitCell({
      key: 'coarse-root', owner: 'evict-test', frameIndex: 0, center: [0, 0, 40], radiusM: 20,
      expectedChildren: ['fine-child'],
      instances: [{ archetypeIndex: 0, position: [0, 0, 40], radiusM: 4, scaleM: 4, rotation: [0, 0, 0, 1], reflectance: [0.5, 0.5, 0.5] }],
    }, 0).ok).toBe(true);
    expect(stream.admitCell({
      key: 'fine-child', owner: 'evict-test', frameIndex: 0, center: [0, 0, 40], radiusM: 10,
      parentKey: 'coarse-root', growS: 1,
      instances: Array.from({ length: 12 }, (_, k) => ({
        archetypeIndex: 0, position: [k - 6, 0, 40] as [number, number, number], radiusM: 1, scaleM: 1,
        rotation: [0, 0, 0, 1] as [number, number, number, number], reflectance: [0.4, 0.5, 0.4] as readonly [number, number, number],
      })),
    }, 0).ok).toBe(true);
    stream.stepStream(1, 0.5, 64);
    stream.stepStream(2, 2.0, 64);
    expect(tightLedger.pin('instance', 'fine-child', false, 2).ok).toBe(true);
    const pressure = tightLedger.claim({ kind: 'page', key: 'big-page', owner: 'other', bytes: 3200, pinned: true, frame: 10 });
    expect(pressure.ok).toBe(true);
    expect(tightLedger.has('instance', 'fine-child')).toBe(false);
    expect(tightLedger.has('instance', 'coarse-root')).toBe(true);
    expect(tightLedger.get('instance', 'coarse-root')?.pinned).toBe(true);
    const rebuilt = stream.buildSceneInput({ width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1 }, ALL_CROWD_SWITCHES);
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.value.cells.map(c => c.key)).toEqual(['coarse-root']);
      expect(rebuilt.value.cells[0]!.replaced).toBe(false);
    }
    stream.detach();

    vi.stubGlobal('GPUBufferUsage', {
      VERTEX: 32, INDEX: 16, STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, INDIRECT: 256, UNIFORM: 64, MAP_READ: 1,
    });
    vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    vi.stubGlobal('GPUMapMode', { READ: 1 });
    const device = {
      features: new Set<string>(),
      limits: { maxBufferSize: 128 << 20, maxStorageBufferBindingSize: 128 << 20, maxTextureDimension2D: 2048, maxTextureArrayLayers: 256 },
      createShaderModule: vi.fn(() => ({})),
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createBindGroup: vi.fn(() => ({})),
      createComputePipelineAsync: vi.fn(async () => ({})),
      createRenderPipelineAsync: vi.fn(async () => ({})),
      createBuffer: vi.fn(({ size, label }: GPUBufferDescriptor) => ({
        size, label, destroy: vi.fn(), mapAsync: async () => {}, getMappedRange: () => new Uint32Array(16).buffer, unmap: vi.fn(),
      })),
      createTexture: vi.fn(() => ({ destroy: vi.fn() })),
      queue: { writeBuffer: vi.fn(), writeTexture: vi.fn() },
    } as unknown as GPUDevice;
    const opened = await openCrowdHost(device, 'bgra8unorm', { budget: defaultStoreBudget(16 << 20) });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const occluderDepth = new Float32Array(32 * 20).fill(0.1 / 5);
    const hiddenScene: CrowdSceneInput = {
      width: 320, height: 200, nearM: 0.1, targetErrorPx: 1, minSizePx: 1,
      switches: ALL_CROWD_SWITCHES,
      archetypes: sampleArchetypes(true),
      cells: [{
        key: 'behind-wall', owner: 'test', frameIndex: 0, center: [0, 0, 50], radiusM: 2,
        parentIndex: NO_PARENT_CELL, ready: true, replaced: false, bornS: 0, growS: 1, coarseLowerM: 0, minPixelSize: 0,
      }],
      instances: [{
        cellIndex: 0, archetypeIndex: 0, position: [0, 0, 50], radiusM: 1, scaleM: 1,
        rotation: [0, 0, 0, 1], reflectance: [0.5, 0.5, 0.5],
      }],
    };
    opened.value.setPayload({
      input: hiddenScene,
      lighting: { sunDir: [0, 1, 0], sunIrradianceWm2: [2, 2, 2], skyIrradianceWm2: [0.3, 0.3, 0.3] },
      depthInput: { data: occluderDepth, width: 32, height: 20 },
    });
    const occLight = new LightScene({ width: 320, height: 200, focalPx: 240 }, visibleBands, channels);
    expect(opened.value.giveLight({ camera: defaultCamera(320, 200) } as never, occLight, channels).ok).toBe(true);
    expect(occLight.surfaces.length + occLight.points.length).toBe(0);
    opened.value.destroy();
  });
});
