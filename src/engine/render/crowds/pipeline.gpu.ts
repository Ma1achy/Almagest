import { retire } from '../gpu/memory/retired.gpu';
import { Underuse } from '../memory/room';
import { RebuiltBuffers } from '../memory/rebuilt.gpu';
import { CAMERA_FRONT_FACE } from '../camera/flight/orientation';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';
import { ChipStore } from '../memory/arena.gpu';
import type { StoreBudget } from '../memory/types';
import {
  COMPACT_WORDS,
  compactUniformWords,
  CULL_WORDS,
  cullUniformWords,
  decodeCrowdCounts,
  drawUniformWords,
  hizPyramidLayout,
  hizUniformWords,
  type PackedCrowd,
  type PackedHizLayout,
} from './pack';
import { compactCode, crowdDrawCode, cullCode, hizCode } from './shader-code';
import { DrawnCopies } from './drawn-copies';
import {
  INDIRECT_WORDS,
  PASS_BIT,
  STATS_WORDS,
  type CrowdCounts,
  type CrowdFault,
} from './types';

// source: WebGPU spec minimum minUniformBufferOffsetAlignment = 256 bytes.
const UNIFORM_STRIDE_BYTES = 256;
const UNIFORM_STRIDE_WORDS = UNIFORM_STRIDE_BYTES / 4;

type BufferBindingKind = 'uniform' | 'dynamic-uniform' | 'read' | 'write';

function makeLayout(device: GPUDevice, label: string, visibility: GPUShaderStageFlags, kinds: readonly BufferBindingKind[]) {
  const group = device.createBindGroupLayout({
    label,
    entries: kinds.map((kind, binding) => {
      if (kind === 'dynamic-uniform') {
        return { binding, visibility, buffer: { type: 'uniform' as const, hasDynamicOffset: true } };
      }
      const type: GPUBufferBindingType = kind === 'uniform' ? 'uniform' : kind === 'read' ? 'read-only-storage' : 'storage';
      return { binding, visibility, buffer: { type } };
    }),
  });
  return { group, pipeline: device.createPipelineLayout({ label, bindGroupLayouts: [group] }) };
}

function makeGroup(
  device: GPUDevice,
  layout: GPUBindGroupLayout,
  buffers: readonly GPUBuffer[],
  dynamicUniformBytes?: number,
): GPUBindGroup {
  return device.createBindGroup({
    layout,
    entries: buffers.map((buffer, binding) => ({
      binding,
      resource: binding === 0 && dynamicUniformBytes !== undefined
        ? { buffer, offset: 0, size: dynamicUniformBytes }
        : { buffer },
    })),
  });
}

function deviceFault(label: string) {
  return (cause: unknown): CrowdFault => ({ kind: 'crowd-device', label, cause });
}

interface CrowdPipelines {
  readonly layouts: {
    readonly hiz: GPUBindGroupLayout;
    readonly cull: GPUBindGroupLayout;
    readonly compact: GPUBindGroupLayout;
    readonly draw: GPUBindGroupLayout;
  };
  readonly hizSeed: GPUComputePipeline;
  readonly hizReduce: GPUComputePipeline;
  readonly cullClear: GPUComputePipeline;
  readonly cullCells: GPUComputePipeline;
  readonly cullInstances: GPUComputePipeline;
  readonly prefixBins: GPUComputePipeline;
  readonly prefixBuckets: GPUComputePipeline;
  readonly scatterInstances: GPUComputePipeline;
  readonly draw: GPURenderPipeline;
}

export async function openCrowdPipeline(
  device: GPUDevice,
  format: GPUTextureFormat,
  options: { readonly store?: ChipStore; readonly budget?: StoreBudget } = {},
): Promise<Result<CrowdPipeline, CrowdFault>> {
  let store = options.store;
  let ownsStore = false;
  if (!store) {
    const openedStore = ChipStore.open(device, options.budget);
    if (!openedStore.ok) {
      return failed({ kind: 'crowd-device', label: 'ChipStore.open', cause: openedStore.error });
    }
    store = openedStore.value;
    ownsStore = true;
  }

  const setup = attempt(() => ({
    hizMod: device.createShaderModule({ label: 'Crowd Hi-Z', code: hizCode() }),
    cullMod: device.createShaderModule({ label: 'Crowd cull', code: cullCode() }),
    compactMod: device.createShaderModule({ label: 'Crowd compact', code: compactCode() }),
    drawMod: device.createShaderModule({ label: 'Crowd draw', code: crowdDrawCode() }),
    hizLayout: makeLayout(device, 'Crowd Hi-Z', GPUShaderStage.COMPUTE, ['dynamic-uniform', 'read', 'write']),
    cullLayout: makeLayout(device, 'Crowd cull', GPUShaderStage.COMPUTE, ['dynamic-uniform', 'read', 'read', 'read', 'read', 'read', 'write', 'write']),
    compactLayout: makeLayout(device, 'Crowd compact', GPUShaderStage.COMPUTE, ['dynamic-uniform', 'read', 'read', 'write', 'write', 'write']),
    drawLayout: makeLayout(device, 'Crowd draw', GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, ['dynamic-uniform', 'read', 'read', 'read', 'read', 'read', 'read']),
  }), deviceFault('openCrowdPipeline'));
  if (!setup.ok) {
    if (ownsStore) store.destroy();
    return setup;
  }

  const { hizMod, cullMod, compactMod, drawMod, hizLayout, cullLayout, compactLayout, drawLayout } = setup.value;
  const pipes = await compiled([
    computePipeline(device, 'Crowd Hi-Z seed', { label: 'Crowd Hi-Z seed', layout: hizLayout.pipeline, compute: { module: hizMod, entryPoint: 'hizSeed' } }),
    computePipeline(device, 'Crowd Hi-Z reduce', { label: 'Crowd Hi-Z reduce', layout: hizLayout.pipeline, compute: { module: hizMod, entryPoint: 'hizReduce' } }),
    computePipeline(device, 'Crowd clear', { label: 'Crowd clear', layout: cullLayout.pipeline, compute: { module: cullMod, entryPoint: 'cullClear' } }),
    computePipeline(device, 'Crowd cells', { label: 'Crowd cells', layout: cullLayout.pipeline, compute: { module: cullMod, entryPoint: 'cullCells' } }),
    computePipeline(device, 'Crowd instances', { label: 'Crowd instances', layout: cullLayout.pipeline, compute: { module: cullMod, entryPoint: 'cullInstances' } }),
    computePipeline(device, 'Crowd bins', { label: 'Crowd bins', layout: compactLayout.pipeline, compute: { module: compactMod, entryPoint: 'prefixBins' } }),
    computePipeline(device, 'Crowd prefix', { label: 'Crowd prefix', layout: compactLayout.pipeline, compute: { module: compactMod, entryPoint: 'prefixBuckets' } }),
    computePipeline(device, 'Crowd scatter', { label: 'Crowd scatter', layout: compactLayout.pipeline, compute: { module: compactMod, entryPoint: 'scatterInstances' } }),
    renderPipeline(device, 'Crowd indirect draw', {
      label: 'Crowd indirect draw',
      layout: drawLayout.pipeline,
      primitive: { topology: 'triangle-list', frontFace: CAMERA_FRONT_FACE, cullMode: 'back' },
      vertex: {
        module: drawMod,
        entryPoint: 'crowdVertex',
        buffers: [{
          arrayStride: 32,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'float32x3' },
            { shaderLocation: 2, offset: 24, format: 'float32x2' },
          ],
        }],
      },
      fragment: { module: drawMod, entryPoint: 'crowdFragment', targets: [{ format }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
    }),
  ]);
  if (!pipes.ok) {
    if (ownsStore) store.destroy();
    return failed({ kind: 'crowd-device', label: pipes.error.label, cause: pipes.error.message });
  }
  const [hizSeed, hizReduce, cullClear, cullCells, cullInstances, prefixBins, prefixBuckets, scatterInstances, draw] = pipes.value;
  const hasIndirectFirstInstance = device.features?.has('indirect-first-instance') ?? false;
  return succeeded(new CrowdPipeline(device, store, ownsStore, hasIndirectFirstInstance, {
    layouts: { hiz: hizLayout.group, cull: cullLayout.group, compact: compactLayout.group, draw: drawLayout.group },
    hizSeed,
    hizReduce,
    cullClear,
    cullCells,
    cullInstances,
    prefixBins,
    prefixBuckets,
    scatterInstances,
    draw,
  }));
}

export class CrowdPipeline {
  private readonly tables: RebuiltBuffers;
  private hizUniform?: GPUBuffer;
  private cullUniform?: GPUBuffer;
  private compactUniform?: GPUBuffer;
  private drawUniform?: GPUBuffer;
  private viewsBuf?: GPUBuffer;
  private cellsBuf?: GPUBuffer;
  private instancesBuf?: GPUBuffer;
  private lodsBuf?: GPUBuffer;
  private depthInputBuf?: GPUBuffer;
  private hizBuf?: GPUBuffer;
  private scratchBuf?: GPUBuffer;
  private countersBuf?: GPUBuffer;
  private indirectBuf?: GPUBuffer;
  private visibleBuf?: GPUBuffer;
  private readbackBuf?: GPUBuffer;
  private hizGroup?: GPUBindGroup;
  private cullGroup?: GPUBindGroup;
  private compactGroup?: GPUBindGroup;
  private drawGroup?: GPUBindGroup;
  private hizLayout: PackedHizLayout = hizPyramidLayout(0, 0);
  private mapping = false;
  private written?: PackedCrowd['instances'];
  private copiedStats = false;
  private destroyed = false;
  private lastPackedMeta: Pick<PackedCrowd, 'slices' | 'bufferBytes' | 'bucketArchetype' | 'bucketLod'> = { slices: [], bufferBytes: 0, bucketArchetype: new Uint32Array(), bucketLod: new Uint32Array() };
  latestCounts?: CrowdCounts;
  encoded = 0;
  onCounts?: (turn: number, counts: CrowdCounts) => void;
  private copiedTurn = 0;
  readonly drawnCopies = new DrawnCopies();

  constructor(
    private readonly device: GPUDevice,
    readonly store: ChipStore,
    private readonly ownsStore: boolean,
    readonly hasIndirectFirstInstance: boolean,
    private readonly pipes: CrowdPipelines,
    private readonly placedBy?: CrowdPipeline,
  ) { this.tables = new RebuiltBuffers(device); }

  beside(): CrowdPipeline {
    return new CrowdPipeline(this.device, this.store, false, this.hasIndirectFirstInstance, this.pipes, this.placedBy ?? this);
  }

  get rows() {
    const { viewsBuf: views, cellsBuf: cells, instancesBuf: instances, visibleBuf: visible, countersBuf: counters, indirectBuf: indirect } = this;
    return views && cells && instances && visible && counters && indirect ? { views, cells, instances, visible, counters, indirect } : undefined;
  }

  private allBuffers(): readonly (GPUBuffer | undefined)[] {
    return [
      this.hizUniform, this.cullUniform, this.compactUniform, this.drawUniform,
      this.viewsBuf, ...this.placedBy ? [] : [this.cellsBuf, this.instancesBuf], this.lodsBuf,
      this.depthInputBuf, this.hizBuf, this.scratchBuf, this.countersBuf,
      this.indirectBuf, this.visibleBuf, this.readbackBuf,
    ];
  }

  get bytes(): number {
    let total = this.ownsStore ? this.store.allocatedGpuBytes : 0;
    for (const buf of this.allBuffers()) total += buf?.size ?? 0;
    return total;
  }

  get indirectBuffer(): GPUBuffer | undefined { return this.indirectBuf; }

  private readonly idle = new Underuse();
  due(nowS: number) { return this.idle.due(nowS) || this.tables.due(nowS); }

  rest(nowS: number) {
    if (!this.viewsBuf) return;
    this.idle.since(nowS);
    this.tables.clear();
    if (!this.idle.due(nowS)) return;
    for (const buffer of this.allBuffers()) if (buffer !== this.readbackBuf) retire(this.device, buffer);
    this.hizUniform = this.cullUniform = this.compactUniform = this.drawUniform = undefined;
    this.viewsBuf = this.cellsBuf = this.instancesBuf = this.lodsBuf = undefined;
    this.depthInputBuf = this.hizBuf = this.scratchBuf = this.countersBuf = undefined;
    this.indirectBuf = this.visibleBuf = this.written = undefined;
    this.hizGroup = this.cullGroup = this.compactGroup = this.drawGroup = undefined;
    this.idle.clear();
  }

  prepare(
    packed: PackedCrowd,
    depthInput?: { readonly data: Float32Array<ArrayBuffer>; readonly width: number; readonly height: number },
    nowS?: number,
  ): Result<void, CrowdFault> {
    this.idle.clear();
    this.tables.nowS = nowS;
    if (this.destroyed) return failed({ kind: 'invalid-crowd', says: 'CrowdPipeline is destroyed.' });
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.hizLayout = depthInput ? hizPyramidLayout(depthInput.width, depthInput.height) : hizPyramidLayout(0, 0);
    this.lastPackedMeta = { slices: packed.slices, bufferBytes: packed.bufferBytes, bucketArchetype: packed.bucketArchetype, bucketLod: packed.bucketLod };

    const sliceCount = Math.max(1, packed.slices.length);
    const hizSlots = Math.max(1, this.hizLayout.levels);

    return attempt(() => {
      let hizDirty = false;
      let cullDirty = false;
      let compactDirty = false;
      let drawDirty = false;

      const hu = this.tables.ensure(this.hizUniform, hizSlots * UNIFORM_STRIDE_BYTES, uniform, 'Crowd Hi-Z uniform');
      this.hizUniform = hu.buffer; hizDirty ||= hu.changed;
      const cu = this.tables.ensure(this.cullUniform, sliceCount * UNIFORM_STRIDE_BYTES, uniform, 'Crowd cull uniform');
      this.cullUniform = cu.buffer; cullDirty ||= cu.changed;
      const mu = this.tables.ensure(this.compactUniform, sliceCount * UNIFORM_STRIDE_BYTES, uniform, 'Crowd compact uniform');
      this.compactUniform = mu.buffer; compactDirty ||= mu.changed;
      const du = this.tables.ensure(this.drawUniform, Math.max(1, packed.bucketCount) * UNIFORM_STRIDE_BYTES, uniform, 'Crowd draw uniform');
      this.drawUniform = du.buffer; drawDirty ||= du.changed;

      const vw = this.tables.ensure(this.viewsBuf, packed.views.byteLength, storage, 'Crowd views');
      this.viewsBuf = vw.buffer; cullDirty ||= vw.changed; drawDirty ||= vw.changed;
      const cl = this.sharedBuffer('cellsBuf') ?? this.tables.ensure(this.cellsBuf, packed.cells.byteLength, storage, 'Crowd cells');
      this.cellsBuf = cl.buffer; cullDirty ||= cl.changed; drawDirty ||= cl.changed;
      const ins = this.sharedBuffer('instancesBuf') ?? this.tables.ensure(this.instancesBuf, packed.instances.byteLength, storage, 'Crowd instances');
      this.instancesBuf = ins.buffer; cullDirty ||= ins.changed; drawDirty ||= ins.changed;
      const ld = this.tables.ensure(this.lodsBuf, packed.lods.byteLength, storage, 'Crowd lods');
      this.lodsBuf = ld.buffer; cullDirty ||= ld.changed; compactDirty ||= ld.changed; drawDirty ||= ld.changed;

      const di = this.tables.ensure(this.depthInputBuf, depthInput ? depthInput.data.byteLength : 16, storage, 'Crowd depth input');
      this.depthInputBuf = di.buffer; hizDirty ||= di.changed;
      const hz = this.tables.ensure(this.hizBuf, this.hizLayout.totalFloats * 4, storage, 'Crowd Hi-Z pyramid');
      this.hizBuf = hz.buffer; hizDirty ||= hz.changed; cullDirty ||= hz.changed;

      const sc = this.tables.ensure(this.scratchBuf, packed.scratchWords * 4, storage, 'Crowd cull scratch');
      this.scratchBuf = sc.buffer; cullDirty ||= sc.changed; compactDirty ||= sc.changed;
      const ct = this.tables.ensure(this.countersBuf, packed.counterWords * 4, storage | GPUBufferUsage.COPY_SRC, 'Crowd counters');
      this.countersBuf = ct.buffer; cullDirty ||= ct.changed; compactDirty ||= ct.changed; drawDirty ||= ct.changed;
      const ind = this.tables.ensure(this.indirectBuf, packed.indirectWords * 4, storage | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC, 'Crowd indirect args');
      this.indirectBuf = ind.buffer; compactDirty ||= ind.changed;
      const vis = this.tables.ensure(this.visibleBuf, packed.visibleWords * 4, storage, 'Crowd visible instances');
      this.visibleBuf = vis.buffer; compactDirty ||= vis.changed; drawDirty ||= vis.changed;

      if (!this.mapping) this.readbackBuf = this.tables.ensure(this.readbackBuf, (STATS_WORDS + packed.indirectWords) * 4, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ, 'Crowd stats readback').buffer;

      const slices = packed.slices.length > 0 ? packed.slices : [{ firstInstance: 0, instanceCount: 0, workgroups: 0 }];

      const hizTable = new Uint32Array(hizSlots * UNIFORM_STRIDE_WORDS);
      if (this.hizLayout.levels > 0) {
        hizTable.set(
          hizUniformWords(
            this.hizLayout.baseWidth,
            this.hizLayout.baseHeight,
            this.hizLayout.baseWidth,
            this.hizLayout.baseHeight,
            0,
            0,
          ),
          0,
        );
        for (let lvl = 1; lvl < this.hizLayout.levels; lvl++) {
          hizTable.set(
            hizUniformWords(
              this.hizLayout.mipWidths[lvl - 1]!,
              this.hizLayout.mipHeights[lvl - 1]!,
              this.hizLayout.mipWidths[lvl]!,
              this.hizLayout.mipHeights[lvl]!,
              this.hizLayout.mipOffsets[lvl - 1]!,
              this.hizLayout.mipOffsets[lvl]!,
            ),
            lvl * UNIFORM_STRIDE_WORDS,
          );
        }
      }

      const cullTable = new Uint32Array(sliceCount * UNIFORM_STRIDE_WORDS);
      const compactTable = new Uint32Array(sliceCount * UNIFORM_STRIDE_WORDS);
      for (let i = 0; i < slices.length; i++) {
        const slice = slices[i]!;
        cullTable.set(cullUniformWords(packed, slice.firstInstance, slice.instanceCount, this.hizLayout), i * UNIFORM_STRIDE_WORDS);
        compactTable.set(compactUniformWords(packed, slice.firstInstance, slice.instanceCount, this.hasIndirectFirstInstance), i * UNIFORM_STRIDE_WORDS);
      }

      this.device.queue.writeBuffer(this.hizUniform, 0, hizTable);
      this.device.queue.writeBuffer(this.cullUniform, 0, cullTable);
      this.device.queue.writeBuffer(this.compactUniform, 0, compactTable);
      this.device.queue.writeBuffer(this.viewsBuf, 0, packed.views);
      if (!this.placedBy) {
        this.device.queue.writeBuffer(this.cellsBuf, 0, packed.cells);
        if (ins.changed || this.written !== packed.instances) this.device.queue.writeBuffer(this.instancesBuf, 0, packed.instances);
        this.written = packed.instances;
      }
      this.device.queue.writeBuffer(this.lodsBuf, 0, packed.lods);
      if (depthInput) {
        this.device.queue.writeBuffer(this.depthInputBuf, 0, depthInput.data);
      }

      if (hizDirty || !this.hizGroup) {
        this.hizGroup = makeGroup(this.device, this.pipes.layouts.hiz, [this.hizUniform, this.depthInputBuf, this.hizBuf], 32);
      }
      if (cullDirty || !this.cullGroup) {
        this.cullGroup = makeGroup(this.device, this.pipes.layouts.cull, [
          this.cullUniform, this.viewsBuf, this.cellsBuf, this.instancesBuf,
          this.lodsBuf, this.hizBuf, this.scratchBuf, this.countersBuf,
        ], 4 * CULL_WORDS);
      }
      if (compactDirty || !this.compactGroup) {
        this.compactGroup = makeGroup(this.device, this.pipes.layouts.compact, [
          this.compactUniform, this.lodsBuf, this.scratchBuf, this.countersBuf, this.indirectBuf, this.visibleBuf,
        ], 4 * COMPACT_WORDS);
      }
      if (drawDirty || !this.drawGroup) {
        this.drawGroup = makeGroup(this.device, this.pipes.layouts.draw, [
          this.drawUniform, this.viewsBuf, this.cellsBuf, this.instancesBuf, this.lodsBuf, this.visibleBuf, this.countersBuf,
        ], 64);
      }
    }, deviceFault('CrowdPipeline.prepare'));
  }

  encodeCompute(encoder: GPUCommandEncoder, packed: PackedCrowd): Result<void, CrowdFault> {
    if (!this.cullGroup || !this.compactGroup) {
      return failed({ kind: 'invalid-crowd', says: 'Call prepare() before encodeCompute().' });
    }
    this.encoded++;
    return attempt(() => {
      if ((packed.flags & PASS_BIT.occlusion) !== 0 && this.hizLayout.levels > 0 && this.hizGroup) {
        const hizPass = encoder.beginComputePass({ label: 'Crowd Hi-Z' });
        hizPass.setPipeline(this.pipes.hizSeed);
        hizPass.setBindGroup(0, this.hizGroup, [0]);
        hizPass.dispatchWorkgroups(Math.ceil(this.hizLayout.baseWidth / 8), Math.ceil(this.hizLayout.baseHeight / 8), 1);
        hizPass.setPipeline(this.pipes.hizReduce);
        for (let lvl = 1; lvl < this.hizLayout.levels; lvl++) {
          hizPass.setBindGroup(0, this.hizGroup, [lvl * UNIFORM_STRIDE_BYTES]);
          hizPass.dispatchWorkgroups(
            Math.ceil(this.hizLayout.mipWidths[lvl]! / 8),
            Math.ceil(this.hizLayout.mipHeights[lvl]! / 8),
            1,
          );
        }
        hizPass.end();
      }

      const slices = packed.slices.length > 0 ? packed.slices : [{ firstInstance: 0, instanceCount: 0, workgroups: 0 }];
      const cullPass = encoder.beginComputePass({ label: 'Crowd cull' });
      cullPass.setBindGroup(0, this.cullGroup!, [0]);
      cullPass.setPipeline(this.pipes.cullClear);
      cullPass.dispatchWorkgroups(Math.ceil(packed.counterWords / 64), 1, 1);
      cullPass.setPipeline(this.pipes.cullCells);
      cullPass.dispatchWorkgroups(Math.ceil(packed.cellCount / 64), 1, 1);
      cullPass.setPipeline(this.pipes.cullInstances);
      for (let i = 0; i < slices.length; i++) {
        const slice = slices[i]!;
        if (slice.workgroups <= 0) continue;
        cullPass.setBindGroup(0, this.cullGroup!, [i * UNIFORM_STRIDE_BYTES]);
        cullPass.dispatchWorkgroups(slice.workgroups, 1, 1);
      }
      cullPass.end();

      const cmpPass = encoder.beginComputePass({ label: 'Crowd compact' });
      cmpPass.setBindGroup(0, this.compactGroup!, [0]);
      cmpPass.setPipeline(this.pipes.prefixBins);
      cmpPass.dispatchWorkgroups(Math.ceil(packed.bucketCount / 64), 1, 1);
      cmpPass.setPipeline(this.pipes.prefixBuckets);
      cmpPass.dispatchWorkgroups(1, 1, 1);
      cmpPass.setPipeline(this.pipes.scatterInstances);
      for (let i = 0; i < slices.length; i++) {
        const slice = slices[i]!;
        if (slice.workgroups <= 0) continue;
        cmpPass.setBindGroup(0, this.compactGroup!, [i * UNIFORM_STRIDE_BYTES]);
        cmpPass.dispatchWorkgroups(slice.workgroups, 1, 1);
      }
      cmpPass.end();

      if (!this.mapping && this.readbackBuf && this.countersBuf) {
        encoder.copyBufferToBuffer(this.countersBuf, 0, this.readbackBuf, 0, STATS_WORDS * 4);
        encoder.copyBufferToBuffer(this.indirectBuf!, 0, this.readbackBuf, STATS_WORDS * 4, packed.indirectWords * 4);
        this.copiedStats = true;
        this.copiedTurn = this.encoded;
      }
    }, deviceFault('CrowdPipeline.encodeCompute'));
  }

  encodeDraw(
    renderPass: GPURenderPassEncoder,
    packed: PackedCrowd,
    lighting: {
      readonly sunDir: readonly [number, number, number];
      readonly sunIrradianceWm2: readonly [number, number, number];
      readonly skyIrradianceWm2: readonly [number, number, number];
      readonly overlayMode?: 'lit' | 'levels' | 'growth';
    },
  ): Result<number, CrowdFault> {
    if (!this.drawGroup || !this.indirectBuf || !this.drawUniform) {
      return failed({ kind: 'invalid-crowd', says: 'Call prepare() before encodeDraw().' });
    }
    return attempt(() => {
      const drawTable = new Uint32Array(Math.max(1, packed.bucketCount) * UNIFORM_STRIDE_WORDS);
      const mode = lighting.overlayMode ?? 'lit';
      for (let b = 0; b < packed.bucketCount; b++) {
        drawTable.set(
          drawUniformWords(
            lighting.sunDir,
            packed.nearM,
            lighting.sunIrradianceWm2,
            packed.archetypeCount,
            lighting.skyIrradianceWm2,
            mode,
            b,
            packed.firstsOffset,
            this.hasIndirectFirstInstance,
          ),
          b * UNIFORM_STRIDE_WORDS,
        );
      }
      this.device.queue.writeBuffer(this.drawUniform!, 0, drawTable);
      renderPass.setPipeline(this.pipes.draw);
      renderPass.setVertexBuffer(0, this.store.meshVertices);
      renderPass.setIndexBuffer(this.store.meshIndices, 'uint32');
      for (let b = 0; b < packed.bucketCount; b++) {
        renderPass.setBindGroup(0, this.drawGroup!, [b * UNIFORM_STRIDE_BYTES]);
        renderPass.drawIndexedIndirect(this.indirectBuf!, b * INDIRECT_WORDS * 4);
      }
      return packed.bucketCount;
    }, deviceFault('CrowdPipeline.encodeDraw'));
  }

  submitted(): void {
    if (!this.copiedStats || this.mapping || !this.readbackBuf || this.destroyed) return;
    this.copiedStats = false;
    this.mapping = true;
    const buf = this.readbackBuf;
    const meta = this.lastPackedMeta, turn = this.copiedTurn;
    heard(buf.mapAsync(GPUMapMode.READ).then(() => {
      if (this.destroyed) return;
      const words = new Uint32Array(buf.getMappedRange());
      this.latestCounts = decodeCrowdCounts(words, meta);
      this.onCounts?.(turn, this.latestCounts);
      this.drawnCopies.read(words.subarray(STATS_WORDS), meta);
      buf.unmap();
    }).finally(() => {
      this.mapping = false;
    }), 'Could not read crowd culling statistics');
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const buf of this.allBuffers()) buf?.destroy();
    if (this.ownsStore) this.store.destroy();
  }

  private sharedBuffer(name: 'cellsBuf' | 'instancesBuf') {
    const buffer = this.placedBy?.[name];
    return buffer && { buffer, changed: buffer !== this[name] };
  }
}
