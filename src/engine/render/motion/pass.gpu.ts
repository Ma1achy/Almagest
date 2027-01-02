import { attempt, failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import type { FlatFrame, Host } from '../frame/hosts';
import type { Lease } from '../gpu/context.gpu';
import { compiled, computePipeline } from '../gpu/pipelines.gpu';
import { channelsOf, type Channels } from '../picture/bands';
import type { LightScene } from '../picture/contract';
import { RADIANCE_PIXEL_BYTES } from '../picture/pack';
import type { GpuCameraChain, GpuRadianceTarget } from '../picture/screen.gpu';
import {
  ALL_MOTION_PASSES,
  DEFAULT_BLUR_CONFIG,
  DEFAULT_MOTION_BUDGET,
  type MotionBlurConfig,
  type MotionBudget,
  type MotionPassSwitches,
  type MotionRenderFault,
  type MotionRenderOutput,
  type MotionScene,
  type MotionWorkCounts,
} from './contract';
import { applyLiveDaylight, extractFrameMotionScene, LiveLightReader } from './live-scene';
import {
  BLUR_UNIFORM_WORDS,
  DEFORM_UNIFORM_WORDS,
  DEFORMED_VERTEX_FLOATS,
  PARTICLE_OUT_FLOATS,
  RASTER_UNIFORM_WORDS,
  SURFACE_HIT_FLOATS,
  blurUniformWords,
  deformUniformWords,
  makeMotionWorkCounts,
  packMotionScene,
  planRanges,
  planTileSlices,
  rasterUniformWords,
  type PackedMotionScene,
  type PackedRasterTiles,
} from './pack';
import { deformMotionReference, rasterMotionReference } from './reference';
import { blurCode, deformCode, rasterCode } from './shader-code';
import { laterHost } from '../frame/later';

type BufferUse = 'uniform' | 'read' | 'write';
const BUFFER_TYPES: Readonly<Record<BufferUse, GPUBufferBindingType>> = {
  uniform: 'uniform',
  read: 'read-only-storage',
  write: 'storage',
};

const deviceFault = (cause: unknown): MotionRenderFault => ({
  kind: 'motion-device',
  message: 'Motion compute pass failed. ' + String(cause),
});

function layoutOf(device: GPUDevice, label: string, uses: readonly BufferUse[], dynamicFirst = false) {
  const group = device.createBindGroupLayout({
    label,
    entries: uses.map((use, binding) => ({
      binding,
      visibility: GPUShaderStage.COMPUTE,
      buffer: {
        type: BUFFER_TYPES[use],
        ...(dynamicFirst && binding === 0 ? { hasDynamicOffset: true } : {}),
      },
    })),
  });
  return { group, pipeline: device.createPipelineLayout({ label, bindGroupLayouts: [group] }) };
}

function groupOf(device: GPUDevice, layout: GPUBindGroupLayout, buffers: readonly GPUBuffer[], firstSizeBytes?: number): GPUBindGroup {
  return device.createBindGroup({
    layout,
    entries: buffers.map((buffer, binding) => ({
      binding,
      resource: firstSizeBytes !== undefined && binding === 0 ? { buffer, offset: 0, size: firstSizeBytes } : { buffer },
    })),
  });
}

interface MotionPipelines {
  readonly layouts: Readonly<Record<'deform' | 'raster' | 'blur', GPUBindGroupLayout>>;
  readonly deformSkinned: GPUComputePipeline;
  readonly deformCloth: GPUComputePipeline;
  readonly deformWater: GPUComputePipeline;
  readonly deformPieces: GPUComputePipeline;
  readonly evaluateParticles: GPUComputePipeline;
  readonly rasterMotionHits: GPUComputePipeline;
  readonly motionBlur: GPUComputePipeline;
}

export async function openMotionPass(device: GPUDevice): Promise<Result<MotionPass, MotionRenderFault>> {
  const modules = attempt(() => ({
    deform: device.createShaderModule({ label: 'Motion deform', code: deformCode() }),
    raster: device.createShaderModule({ label: 'Motion raster', code: rasterCode() }),
    blur: device.createShaderModule({ label: 'Motion blur', code: blurCode() }),
    deformLayout: layoutOf(device, 'Motion deform', ['uniform', 'read', 'read', 'read', 'read', 'read', 'write', 'write'], true),
    rasterLayout: layoutOf(device, 'Motion raster', ['uniform', 'read', 'read', 'read', 'read', 'read', 'write'], true),
    blurLayout: layoutOf(device, 'Motion blur', ['uniform', 'read', 'write']),
  }), deviceFault);
  if (!modules.ok) return modules;
  const { deform, raster, blur, deformLayout, rasterLayout, blurLayout } = modules.value;
  const pipes = await compiled([
    computePipeline(device, 'Motion deform skinned', { label: 'Motion deform skinned', layout: deformLayout.pipeline, compute: { module: deform, entryPoint: 'deformSkinned' } }),
    computePipeline(device, 'Motion deform cloth', { label: 'Motion deform cloth', layout: deformLayout.pipeline, compute: { module: deform, entryPoint: 'deformCloth' } }),
    computePipeline(device, 'Motion deform water', { label: 'Motion deform water', layout: deformLayout.pipeline, compute: { module: deform, entryPoint: 'deformWater' } }),
    computePipeline(device, 'Motion deform pieces', { label: 'Motion deform pieces', layout: deformLayout.pipeline, compute: { module: deform, entryPoint: 'deformPieces' } }),
    computePipeline(device, 'Motion evaluate particles', { label: 'Motion evaluate particles', layout: deformLayout.pipeline, compute: { module: deform, entryPoint: 'evaluateParticles' } }),
    computePipeline(device, 'Motion raster hits', { label: 'Motion raster hits', layout: rasterLayout.pipeline, compute: { module: raster, entryPoint: 'rasterMotionHits' } }),
    computePipeline(device, 'Motion shutter blur', { label: 'Motion shutter blur', layout: blurLayout.pipeline, compute: { module: blur, entryPoint: 'motionBlur' } }),
  ]);
  if (!pipes.ok) return failed(deviceFault(pipes.error.message));
  const [deformSkinned, deformCloth, deformWater, deformPieces, evaluateParticles, rasterMotionHits, motionBlur] = pipes.value;
  return succeeded(new MotionPass(device, {
    layouts: { deform: deformLayout.group, raster: rasterLayout.group, blur: blurLayout.group },
    deformSkinned,
    deformCloth,
    deformWater,
    deformPieces,
    evaluateParticles,
    rasterMotionHits,
    motionBlur,
  }));
}

export class MotionPass {
  private deformUniform?: GPUBuffer;
  private rasterUniform?: GPUBuffer;
  private blurUniform?: GPUBuffer;
  private restBuf?: GPUBuffer;
  private jointsNowBuf?: GPUBuffer;
  private jointsPrevBuf?: GPUBuffer;
  private auxFloatsBuf?: GPUBuffer;
  private auxWordsBuf?: GPUBuffer;
  private deformedBuf?: GPUBuffer;
  private particleOutBuf?: GPUBuffer;
  private trisBuf?: GPUBuffer;
  private tilesBuf?: GPUBuffer;
  private surfaceHitsBuf?: GPUBuffer;
  private shadowBvhBuf?: GPUBuffer;
  private shadowIdxBuf?: GPUBuffer;
  private blurredRadianceBuf?: GPUBuffer;
  private deformGroup?: GPUBindGroup;
  private rasterGroup?: GPUBindGroup;
  private latestCounts: MotionWorkCounts = {
    skinnedVertices: 0, clothVertices: 0, waterVertices: 0, pieceVertices: 0, staticVertices: 0,
    totalVertices: 0, totalTriangles: 0, particleSlots: 0, particlesAlive: 0,
    rasterTiles: 0, rasterPixelsHit: 0, triangleTests: 0, blurPixels: 0, slices: 0, bytes: 0,
  };

  constructor(private readonly device: GPUDevice, private readonly pipes: MotionPipelines) {}

  get counts(): MotionWorkCounts { return this.latestCounts; }
  get surfaceHitsBuffer(): GPUBuffer | undefined { return this.surfaceHitsBuf; }
  get deformedBuffer(): GPUBuffer | undefined { return this.deformedBuf; }
  get particleOutputBuffer(): GPUBuffer | undefined { return this.particleOutBuf; }
  get blurredBuffer(): GPUBuffer | undefined { return this.blurredRadianceBuf; }

  get bytes(): number {
    let total = 0;
    for (const buf of [
      this.deformUniform, this.rasterUniform, this.blurUniform, this.restBuf, this.jointsNowBuf,
      this.jointsPrevBuf, this.auxFloatsBuf, this.auxWordsBuf, this.deformedBuf, this.particleOutBuf,
      this.trisBuf, this.tilesBuf, this.surfaceHitsBuf, this.shadowBvhBuf, this.shadowIdxBuf, this.blurredRadianceBuf,
    ]) {
      total += buf?.size ?? 0;
    }
    return total;
  }

  private ensure(current: GPUBuffer | undefined, size: number, usage: GPUBufferUsageFlags, label: string): { buffer: GPUBuffer; changed: boolean } {
    const aligned = Math.max(16, Math.ceil(size / 16) * 16);
    if (current && current.size >= aligned) return { buffer: current, changed: false };
    current?.destroy();
    return { buffer: this.device.createBuffer({ label, size: aligned, usage }), changed: true };
  }

  upload(packed: PackedMotionScene, tiles: PackedRasterTiles): Result<void, MotionRenderFault> {
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const rw = storage | GPUBufferUsage.COPY_SRC;
    return attempt(() => {
      let dDirty = false;
      let rDirty = false;

      const du = this.ensure(this.deformUniform, DEFORM_UNIFORM_WORDS * 4, uniform, 'Motion deform uniform');
      this.deformUniform = du.buffer; dDirty ||= du.changed;
      const ru = this.ensure(this.rasterUniform, RASTER_UNIFORM_WORDS * 4, uniform, 'Motion raster uniform');
      this.rasterUniform = ru.buffer; rDirty ||= ru.changed;
      const bu = this.ensure(this.blurUniform, BLUR_UNIFORM_WORDS * 4, uniform, 'Motion blur uniform');
      this.blurUniform = bu.buffer;

      const rv = this.ensure(this.restBuf, packed.restVerts.byteLength, storage, 'Motion rest vertices');
      this.restBuf = rv.buffer; dDirty ||= rv.changed;
      const jn = this.ensure(this.jointsNowBuf, packed.jointsNow.byteLength, storage, 'Motion joints now');
      this.jointsNowBuf = jn.buffer; dDirty ||= jn.changed;
      const jp = this.ensure(this.jointsPrevBuf, packed.jointsPrev.byteLength, storage, 'Motion joints prev');
      this.jointsPrevBuf = jp.buffer; dDirty ||= jp.changed;
      const af = this.ensure(this.auxFloatsBuf, packed.auxFloats.byteLength, storage, 'Motion aux floats');
      this.auxFloatsBuf = af.buffer; dDirty ||= af.changed;
      const au = this.ensure(this.auxWordsBuf, packed.auxWords.byteLength, storage, 'Motion aux words');
      this.auxWordsBuf = au.buffer; dDirty ||= au.changed;

      const dv = this.ensure(this.deformedBuf, Math.max(1, packed.totalVertCount) * DEFORMED_VERTEX_FLOATS * 4, rw, 'Motion deformed vertices');
      this.deformedBuf = dv.buffer; dDirty ||= dv.changed; rDirty ||= dv.changed;
      const po = this.ensure(this.particleOutBuf, Math.max(1, packed.particleSlotCount) * PARTICLE_OUT_FLOATS * 4, rw, 'Motion particles out');
      this.particleOutBuf = po.buffer; dDirty ||= po.changed;

      const tr = this.ensure(this.trisBuf, packed.triangles.byteLength, storage, 'Motion triangles');
      this.trisBuf = tr.buffer; rDirty ||= tr.changed;
      const tl = this.ensure(this.tilesBuf, tiles.tileData.byteLength, storage, 'Motion raster tiles');
      this.tilesBuf = tl.buffer; rDirty ||= tl.changed;
      const sh = this.ensure(this.surfaceHitsBuf, packed.width * packed.height * SURFACE_HIT_FLOATS * 4, rw, 'Motion surface hits');
      this.surfaceHitsBuf = sh.buffer; rDirty ||= sh.changed;
      const sb = this.ensure(this.shadowBvhBuf, tiles.shadowBvhNodes.byteLength, storage, 'Motion shadow BVH');
      this.shadowBvhBuf = sb.buffer; rDirty ||= sb.changed;
      const si = this.ensure(this.shadowIdxBuf, tiles.shadowBvhIndices.byteLength, storage, 'Motion shadow indices');
      this.shadowIdxBuf = si.buffer; rDirty ||= si.changed;

      this.device.queue.writeBuffer(this.restBuf, 0, packed.restVerts);
      this.device.queue.writeBuffer(this.jointsNowBuf, 0, packed.jointsNow);
      this.device.queue.writeBuffer(this.jointsPrevBuf, 0, packed.jointsPrev);
      this.device.queue.writeBuffer(this.auxFloatsBuf, 0, packed.auxFloats);
      this.device.queue.writeBuffer(this.auxWordsBuf, 0, packed.auxWords);
      this.device.queue.writeBuffer(this.trisBuf, 0, packed.triangles);
      this.device.queue.writeBuffer(this.tilesBuf, 0, tiles.tileData);
      this.device.queue.writeBuffer(this.shadowBvhBuf, 0, tiles.shadowBvhNodes);
      this.device.queue.writeBuffer(this.shadowIdxBuf, 0, tiles.shadowBvhIndices);

      if (dDirty || !this.deformGroup) {
        this.deformGroup = groupOf(this.device, this.pipes.layouts.deform, [
          this.deformUniform, this.restBuf, this.jointsNowBuf, this.jointsPrevBuf,
          this.auxFloatsBuf, this.auxWordsBuf, this.deformedBuf, this.particleOutBuf,
        ], DEFORM_UNIFORM_WORDS * 4);
      }
      if (rDirty || !this.rasterGroup) {
        this.rasterGroup = groupOf(this.device, this.pipes.layouts.raster, [
          this.rasterUniform, this.deformedBuf, this.trisBuf, this.tilesBuf,
          this.shadowBvhBuf, this.shadowIdxBuf, this.surfaceHitsBuf,
        ], RASTER_UNIFORM_WORDS * 4);
      }
    }, deviceFault);
  }

  encodeDeformAndRaster(
    encoder: GPUCommandEncoder,
    scene: MotionScene,
    packed: PackedMotionScene,
    tiles: PackedRasterTiles,
  ): Result<MotionWorkCounts, MotionRenderFault> {
    const uploaded = this.upload(packed, tiles);
    if (!uploaded.ok) return uploaded;
    return attempt(() => {
      const uniformUsage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
      const align = Math.max(256, this.device.limits?.minUniformBufferOffsetAlignment ?? 256);
      const deformStride = Math.ceil((DEFORM_UNIFORM_WORDS * 4) / align) * align;
      const rasterStride = Math.ceil((RASTER_UNIFORM_WORDS * 4) / align) * align;

      const deformJobs: { readonly pipe: GPUComputePipeline; readonly first: number; readonly count: number }[] = [];
      const queueDeform = (pipe: GPUComputePipeline, total: number, maxPerSlice: number) => {
        for (const range of planRanges(total, maxPerSlice)) {
          deformJobs.push({ pipe, first: range.first, count: range.count });
        }
      };

      queueDeform(this.pipes.deformSkinned, packed.skinnedVertCount, packed.budget.maxVerticesPerSlice);
      if (packed.switches.cloth) queueDeform(this.pipes.deformCloth, packed.clothVertCount, packed.budget.maxVerticesPerSlice);
      if (packed.switches.water) queueDeform(this.pipes.deformWater, packed.waterVertCount, packed.budget.maxVerticesPerSlice);
      if (packed.switches.pieces) queueDeform(this.pipes.deformPieces, packed.pieceVertCount, packed.budget.maxVerticesPerSlice);
      if (packed.switches.particles) queueDeform(this.pipes.evaluateParticles, packed.particleSlotCount, packed.budget.maxParticlesPerSlice);

      let slices = 0;
      if (deformJobs.length > 0) {
        const deformBytes = deformJobs.length * deformStride;
        const du = this.ensure(this.deformUniform, deformBytes, uniformUsage, 'Motion deform uniform');
        this.deformUniform = du.buffer;
        if (du.changed || !this.deformGroup) {
          this.deformGroup = groupOf(this.device, this.pipes.layouts.deform, [
            this.deformUniform, this.restBuf!, this.jointsNowBuf!, this.jointsPrevBuf!,
            this.auxFloatsBuf!, this.auxWordsBuf!, this.deformedBuf!, this.particleOutBuf!,
          ], DEFORM_UNIFORM_WORDS * 4);
        }
        const packedUniforms = new Uint8Array(deformBytes);
        for (let i = 0; i < deformJobs.length; i++) {
          const job = deformJobs[i]!;
          const words = deformUniformWords(packed, scene.camera, scene.lighting, job.first, job.count);
          packedUniforms.set(new Uint8Array(words.buffer, words.byteOffset, words.byteLength), i * deformStride);
        }
        this.device.queue.writeBuffer(this.deformUniform, 0, packedUniforms);
        for (let i = 0; i < deformJobs.length; i++) {
          const job = deformJobs[i]!;
          const pass = encoder.beginComputePass({ label: 'Motion deform slice' });
          pass.setPipeline(job.pipe);
          pass.setBindGroup(0, this.deformGroup, [i * deformStride]);
          pass.dispatchWorkgroups(Math.ceil(job.count / 64), 1, 1);
          pass.end();
          slices++;
        }
      }

      if (packed.switches.raster) {
        const rasterJobs = planTileSlices(tiles.tileWork, packed.budget);
        if (rasterJobs.length > 0) {
          const rasterBytes = rasterJobs.length * rasterStride;
          const ru = this.ensure(this.rasterUniform, rasterBytes, uniformUsage, 'Motion raster uniform');
          this.rasterUniform = ru.buffer;
          if (ru.changed || !this.rasterGroup) {
            this.rasterGroup = groupOf(this.device, this.pipes.layouts.raster, [
              this.rasterUniform, this.deformedBuf!, this.trisBuf!, this.tilesBuf!,
              this.shadowBvhBuf!, this.shadowIdxBuf!, this.surfaceHitsBuf!,
            ], RASTER_UNIFORM_WORDS * 4);
          }
          const packedUniforms = new Uint8Array(rasterBytes);
          for (let i = 0; i < rasterJobs.length; i++) {
            const range = rasterJobs[i]!;
            const words = rasterUniformWords(packed, scene.camera, scene.lighting, range.first, range.count, tiles.shadowBvhNodeCount);
            packedUniforms.set(new Uint8Array(words.buffer, words.byteOffset, words.byteLength), i * rasterStride);
          }
          this.device.queue.writeBuffer(this.rasterUniform, 0, packedUniforms);
          const groupsPerSide = Math.ceil(tiles.tilePx / 8);
          for (let i = 0; i < rasterJobs.length; i++) {
            const range = rasterJobs[i]!;
            const pass = encoder.beginComputePass({ label: 'Motion raster slice' });
            pass.setPipeline(this.pipes.rasterMotionHits);
            pass.setBindGroup(0, this.rasterGroup, [i * rasterStride]);
            pass.dispatchWorkgroups(range.count * groupsPerSide, groupsPerSide, 1);
            pass.end();
            slices++;
          }
        }
      }

      this.latestCounts = makeMotionWorkCounts(packed, packed.switches, {
        particlesAlive: 0,
        rasterTiles: tiles.tileCount,
        rasterPixelsHit: 0,
        triangleTests: 0,
        slices,
        bytes: this.bytes,
      });
      return this.latestCounts;
    }, deviceFault);
  }

  encodeBlur(
    encoder: GPUCommandEncoder,
    radianceIn: GPUBuffer,
    width: number,
    height: number,
    enabled: boolean,
    config: MotionBlurConfig = DEFAULT_BLUR_CONFIG,
  ): Result<GPUBuffer, MotionRenderFault> {
    return attempt(() => {
      const bu = this.ensure(this.blurUniform, BLUR_UNIFORM_WORDS * 4, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'Motion blur uniform');
      this.blurUniform = bu.buffer;
      const out = this.ensure(this.blurredRadianceBuf, width * height * RADIANCE_PIXEL_BYTES, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, 'Motion blurred radiance');
      this.blurredRadianceBuf = out.buffer;
      this.device.queue.writeBuffer(this.blurUniform, 0, blurUniformWords(width, height, enabled, config));
      const group = groupOf(this.device, this.pipes.layouts.blur, [this.blurUniform, radianceIn, this.blurredRadianceBuf]);
      const pass = encoder.beginComputePass({ label: 'Motion shutter blur' });
      pass.setPipeline(this.pipes.motionBlur);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil((width * height) / 64), 1, 1);
      pass.end();
      return this.blurredRadianceBuf;
    }, deviceFault);
  }

  pack(scene: MotionScene, switches: MotionPassSwitches = ALL_MOTION_PASSES, budget: MotionBudget = DEFAULT_MOTION_BUDGET): Result<PackedMotionScene, MotionRenderFault> {
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    return packMotionScene(scene, switches, budget, limit);
  }

  destroy(): void {
    for (const buf of [
      this.deformUniform, this.rasterUniform, this.blurUniform, this.restBuf, this.jointsNowBuf,
      this.jointsPrevBuf, this.auxFloatsBuf, this.auxWordsBuf, this.deformedBuf, this.particleOutBuf,
      this.trisBuf, this.tilesBuf, this.surfaceHitsBuf, this.shadowBvhBuf, this.shadowIdxBuf, this.blurredRadianceBuf,
    ]) {
      buf?.destroy();
    }
  }
}

function faultMessage(fault: MotionRenderFault): string {
  switch (fault.kind) {
    case 'motion-device': return fault.message;
    case 'outside-law': return fault.says;
    case 'motion-limit': return `Motion buffer ${fault.bytes} B exceeds limit ${fault.limitBytes} B`;
    default: return unhandled(fault);
  }
}

function supportsCompute(device: GPUDevice): boolean {
  return typeof device.createBindGroupLayout === 'function'
    && typeof device.createPipelineLayout === 'function'
    && typeof device.createComputePipelineAsync === 'function';
}

export function wrapWithMotionBlur<Optical, Signal, Developed>(
  pass: MotionPass,
  base: GpuCameraChain<Optical, Signal, Developed>,
  enabled = true,
  config: MotionBlurConfig = DEFAULT_BLUR_CONFIG,
): GpuCameraChain<Optical, Signal, Developed> {
  return {
    optics(scene, step): Answer<Optical> {
      const blurred = pass.encodeBlur(step.encoder, scene.buffer, scene.width, scene.height, enabled, config);
      if (!blurred.ok) return failed({ kind: 'outside-law', law: 'motion-blur', says: faultMessage(blurred.error) });
      const next: GpuRadianceTarget = { ...scene, buffer: blurred.value };
      return base.optics(next, step);
    },
    sensor: (image, step) => base.sensor(image, step),
    film: (signal, step) => base.film(signal, step),
    look: (image, step) => base.look(image, step),
  };
}

export async function openMotionHost({ device }: Lease, take?: Take): Promise<Host<FlatFrame>> {
  if (!supportsCompute(device)) {
    return new MotionHost(undefined, device, take);
  }
  const opened = await openMotionPass(device);
  return new MotionHost(opened, device, take);
}

export const motionLater = (lease: Lease, take?: Take): Host<FlatFrame> => laterHost({
  name: 'body', needs: ['scene', 'camera', 'frames', 'reading'], asks: frame => !!extractFrameMotionScene(frame), open: () => openMotionHost(lease, take),
});

export class MotionHost implements Host<FlatFrame> {
  readonly name = 'body';
  readonly needs = ['scene', 'camera', 'frames', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  private latestOutput?: MotionRenderOutput;
  private liveScene?: MotionScene;
  private switches: MotionPassSwitches = ALL_MOTION_PASSES;
  private budget: MotionBudget = DEFAULT_MOTION_BUDGET;
  private gpuDispatches = 0;
  private readonly pass?: MotionPass;
  private readonly openFault?: string;
  private readonly liveLight?: LiveLightReader;

  constructor(
    opened: MotionPass | Result<MotionPass, MotionRenderFault> | undefined,
    private readonly device?: GPUDevice,
    take?: Take,
  ) {
    if (opened && 'ok' in opened) {
      if (opened.ok) this.pass = opened.value;
      else this.openFault = faultMessage(opened.error);
    } else {
      this.pass = opened;
    }
    if (take) this.liveLight = new LiveLightReader(take);
  }

  get motionPass(): MotionPass | undefined { return this.pass; }
  get dispatches(): number { return this.gpuDispatches; }

  setOutput(output: MotionRenderOutput | undefined): void {
    this.latestOutput = output;
  }

  setScene(scene: MotionScene | undefined): void {
    this.liveScene = scene;
    this.latestOutput = undefined;
  }

  setSwitches(switches: MotionPassSwitches): void {
    this.switches = switches;
    this.latestOutput = undefined;
  }

  setBudget(budget: MotionBudget): void {
    this.budget = budget;
    this.latestOutput = undefined;
  }

  blurCameraChain<Optical, Signal, Developed>(
    base: GpuCameraChain<Optical, Signal, Developed>,
    enabled = true,
    config: MotionBlurConfig = DEFAULT_BLUR_CONFIG,
  ): GpuCameraChain<Optical, Signal, Developed> {
    if (!this.pass) return base;
    return wrapWithMotionBlur(this.pass, base, enabled && this.switches.blur, config);
  }

  get bytes(): number {
    return (this.pass?.bytes ?? 0) + (this.latestOutput ? this.latestOutput.surfaceHits.data.byteLength : 0);
  }

  private recordFault(frame: FlatFrame, message: string): void {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(message)) faults.push(message);
  }

  private evaluateLive(frame: FlatFrame, scene: MotionScene, channels?: Channels): Result<MotionRenderOutput, MotionRenderFault> {
    let litScene = scene;
    if (this.liveLight && frame.reading?.eye && channels) {
      const daylight = this.liveLight.read({ address: frame.reading.eye.address, moment: frame.reading.eye.time }, channels);
      if (!daylight.ok) {
        this.recordFault(frame, `Motion light at ${frame.reading.eye.address}: ${daylight.error.kind}`);
      } else if (daylight.value) {
        litScene = applyLiveDaylight(scene, daylight.value, channels);
      }
    }
    const limit = this.device
      ? Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize)
      : 128 << 20;
    const deformed = deformMotionReference(litScene, this.switches, this.budget, limit);
    if (!deformed.ok) return deformed;

    let slices = 0;
    if (this.pass && this.device) {
      const submitted = attempt(() => {
        const encoder = this.device!.createCommandEncoder();
        const encoded = this.pass!.encodeDeformAndRaster(encoder, litScene, deformed.value.packed, deformed.value.tiles);
        if (!encoded.ok) return encoded;
        if (typeof encoder.finish === 'function' && typeof this.device!.queue.submit === 'function') {
          this.device!.queue.submit([encoder.finish()]);
        }
        this.gpuDispatches++;
        return encoded;
      }, deviceFault);
      if (!submitted.ok) return submitted;
      if (!submitted.value.ok) return submitted.value;
      slices = submitted.value.value.slices;
    }

    const { surfaceHits, pixelsHit, triangleTests } = rasterMotionReference(litScene, deformed.value);
    const { packed, tiles, points, particlesAlive } = deformed.value;
    const fallbackSlices = planRanges(packed.skinnedVertCount, this.budget.maxVerticesPerSlice).length
      + planRanges(packed.clothVertCount, this.budget.maxVerticesPerSlice).length
      + planRanges(packed.waterVertCount, this.budget.maxVerticesPerSlice).length
      + planRanges(packed.pieceVertCount, this.budget.maxVerticesPerSlice).length
      + planRanges(packed.particleSlotCount, this.budget.maxParticlesPerSlice).length
      + (this.switches.raster ? planTileSlices(tiles.tileWork, this.budget).length : 0);

    return succeeded({
      surfaceHits,
      points,
      switches: this.switches,
      counts: makeMotionWorkCounts(packed, this.switches, {
        particlesAlive,
        rasterTiles: tiles.tileCount,
        rasterPixelsHit: pixelsHit,
        triangleTests,
        slices: slices || Math.max(1, fallbackSlices),
        bytes: (this.pass?.bytes ?? 0) + packed.bytes,
      }),
    });
  }

  giveLight(frame: FlatFrame, scene: LightScene, channels: Channels): Answer<void> {
    if (this.openFault) return failed({ kind: 'outside-law', law: 'motion-render', says: this.openFault });
    if (!this.latestOutput) {
      const live = extractFrameMotionScene(frame) ?? this.liveScene;
      if (live) {
        const evaluated = this.evaluateLive(frame, live, channels);
        if (!evaluated.ok) return failed({ kind: 'outside-law', law: 'motion-render', says: faultMessage(evaluated.error) });
        this.latestOutput = evaluated.value;
      }
    }
    if (!this.latestOutput) return succeeded(undefined);
    scene.surfaceHits = this.latestOutput.surfaceHits;
    for (const pt of this.latestOutput.points) scene.add(pt);
    return succeeded(undefined);
  }

  prepare(frame: FlatFrame): boolean {
    if (this.openFault) {
      this.recordFault(frame, this.openFault);
      return false;
    }
    const live = extractFrameMotionScene(frame) ?? this.liveScene;
    if (!live) return !!this.latestOutput;
    const bands = frame.surface?.bands ?? frame.points?.light.bands;
    const chRes = bands ? channelsOf(bands) : undefined;
    const evaluated = this.evaluateLive(frame, live, chRes?.ok ? chRes.value : undefined);
    if (!evaluated.ok) {
      this.recordFault(frame, faultMessage(evaluated.error));
      return false;
    }
    this.latestOutput = evaluated.value;
    return true;
  }

  draw(_frame: FlatFrame): boolean {
    return false;
  }

  destroy(): void {
    this.liveLight?.destroy();
    this.pass?.destroy();
    this.latestOutput = undefined;
    this.liveScene = undefined;
  }
}
