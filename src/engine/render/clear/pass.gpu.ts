import type { Bands } from '../../../core/physics/light/emission/bands';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import type { Channels } from '../picture/bands';
import { RADIANCE_PIXEL_BYTES } from '../picture/pack';
import type { GpuRadianceTarget, SurfaceHitEncodeStep } from '../picture/screen.gpu';
import { compiled, computePipeline } from '../gpu/pipelines.gpu';
import type { ClearScene, ClearWorkStats } from './contract';
import { CLEAR_UNIFORM_WORDS, CLEAR_WORK_WORDS, clearUniformWords, packClearScene, type PackedClearScene } from './pack';
import { clearComposeCode, clearHitsCode } from './shader-code';

export type ClearGpuFault = { readonly kind: 'clear-gpu'; readonly message: string };
const gpuFault = (cause: unknown): ClearGpuFault => ({ kind: 'clear-gpu', message: 'Could not run clear pass. ' + String(cause) });

// source: 16x16 tiles capped per submission to stay under the 100 ms GPU guard on a plain device.
export const MAX_CLEAR_TILES_PER_SLICE = 64;
export const MAX_CLEAR_WORK_PER_SLICE = 16_384;

type ClearBufferUse = 'uniform' | 'read' | 'write';
const CLEAR_BUFFER_TYPES: Readonly<Record<ClearBufferUse, GPUBufferBindingType>> = {
  uniform: 'uniform',
  read: 'read-only-storage',
  write: 'storage',
};

interface ClearPipelines {
  readonly layout: GPUBindGroupLayout;
  readonly resetStats: GPUComputePipeline;
  readonly composeTile: GPUComputePipeline;
  readonly surfaceHits: GPUComputePipeline;
}

export async function openClearPass(device: GPUDevice): Promise<Result<ClearPass, ClearGpuFault>> {
  const made = attempt(() => {
    const shader = device.createShaderModule({ label: 'Compose clear tiles', code: clearComposeCode() });
    const uses: readonly ClearBufferUse[] = ['uniform', 'read', 'read', 'read', 'read', 'write', 'write'];
    const layout = device.createBindGroupLayout({
      label: 'Compose clear tiles',
      entries: uses.map((use, binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: CLEAR_BUFFER_TYPES[use] },
      })),
    });
    const pipelineLayout = device.createPipelineLayout({ label: 'Compose clear tiles', bindGroupLayouts: [layout] });
    const hits = device.createShaderModule({ label: 'Clear surface hits', code: clearHitsCode() });
    return { shader, layout, pipelineLayout, hits };
  }, gpuFault);
  if (!made.ok) return made;
  const { shader, layout, pipelineLayout } = made.value;
  const pipes = await compiled([
    computePipeline(device, 'Reset clear work stats', {
      label: 'Reset clear work stats',
      layout: pipelineLayout,
      compute: { module: shader, entryPoint: 'clearWorkStats' },
    }),
    computePipeline(device, 'Compose clear tiles', {
      label: 'Compose clear tiles',
      layout: pipelineLayout,
      compute: { module: shader, entryPoint: 'composeClearTile' },
    }),
    computePipeline(device, 'Clear surface hits', {
      label: 'Clear surface hits',
      layout: pipelineLayout,
      compute: { module: made.value.hits, entryPoint: 'clearSurfaceHits' },
    }),
  ]);
  if (!pipes.ok) return failed(gpuFault(pipes.error.message));
  const [resetStats, composeTile, surfaceHits] = pipes.value;
  return succeeded(new ClearPass(device, { layout, resetStats, composeTile, surfaceHits }));
}

interface PendingClearJob {
  readonly packed: PackedClearScene;
  readonly bands: Bands;
  readonly channels: Channels;
  nextTile: number;
  dispatches: number;
}

export class ClearPass {
  private uniformBuf?: GPUBuffer;
  private tileBuf?: GPUBuffer;
  private primBuf?: GPUBuffer;
  private matBuf?: GPUBuffer;
  private surfaceBuf?: GPUBuffer;
  private radianceBuf?: GPUBuffer;
  private statsBuf?: GPUBuffer;
  private readbackBuf?: GPUBuffer;
  private group?: GPUBindGroup;
  private pending?: PendingClearJob;
  private completed?: { packed: PackedClearScene; bands: Bands; channels: Channels };
  private mapping = false;
  private copiedStats = false;
  private destroyed = false;
  readonly stats: {
    pixels: number;
    tiles: number;
    passes: number;
    raySamples: number;
    maxRaySamples: number;
    interfaceCrossings: number;
    volumeSteps: number;
    refractionRays: number;
    reflectionRays: number;
    causticSamples: number;
  } = {
    pixels: 0,
    tiles: 0,
    passes: 0,
    raySamples: 0,
    maxRaySamples: 0,
    interfaceCrossings: 0,
    volumeSteps: 0,
    refractionRays: 0,
    reflectionRays: 0,
    causticSamples: 0,
  };

  constructor(private readonly device: GPUDevice, private readonly pipes: ClearPipelines) {}

  get waiting(): boolean { return !!this.pending; }
  get ready(): boolean { return !!this.completed && !!this.radianceBuf; }

  get bytes(): number {
    let total = 0;
    for (const buf of [
      this.uniformBuf, this.tileBuf, this.primBuf, this.matBuf,
      this.surfaceBuf, this.radianceBuf, this.statsBuf, this.readbackBuf,
    ]) {
      total += buf?.size ?? 0;
    }
    return total;
  }

  get target(): GpuRadianceTarget | undefined {
    if (!this.completed || !this.radianceBuf) return;
    const { packed, bands, channels } = this.completed;
    return {
      width: packed.width,
      height: packed.height,
      bands,
      channels,
      buffer: this.radianceBuf,
      bytes: packed.width * packed.height * RADIANCE_PIXEL_BYTES,
      focalPx: packed.focalPx,
    };
  }

  workStats(): ClearWorkStats {
    return { ...this.stats };
  }

  private ensureBuffer(current: GPUBuffer | undefined, size: number, usage: GPUBufferUsageFlags, label: string): { buffer: GPUBuffer; changed: boolean } {
    const aligned = Math.max(16, Math.ceil(size / 16) * 16);
    if (current && current.size >= aligned) return { buffer: current, changed: false };
    current?.destroy();
    return { buffer: this.device.createBuffer({ label, size: aligned, usage }), changed: true };
  }

  beginScene(scene: ClearScene, tilePx?: number): Result<PackedClearScene, ClearGpuFault> {
    return this.upload(scene, tilePx);
  }

  encodeSurfaceHits(scene: ClearScene, step: SurfaceHitEncodeStep, preserve: boolean): Result<void, ClearGpuFault> {
    if (this.pending || this.destroyed) return failed(gpuFault('Use an idle clear pass for frame hits.'));
    const { target } = step;
    if (scene.view.width !== target.width || scene.view.height !== target.height) {
      return failed(gpuFault('Match clear hits to the picture dimensions.'));
    }
    if (!scene.sdfBricks.length) return succeeded(undefined);
    if (target.kind === 'look') return failed(gpuFault('Further looks at a clear body are not in yet.'));
    const result = this.upload(scene, undefined, { step, preserve });
    return result.ok ? succeeded(undefined) : result;
  }

  private upload(scene: ClearScene, tilePx?: number, frame?: { step: SurfaceHitEncodeStep; preserve: boolean }): Result<PackedClearScene, ClearGpuFault> {
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    const packed = packClearScene(scene, limit, tilePx);
    if (!packed.ok) return failed(gpuFault(packed.error.kind === 'outside-law' ? packed.error.says : JSON.stringify(packed.error)));
    const data = packed.value;
    const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    const pixels = data.width * data.height;
    const uploaded = attempt(() => {
      let dirty = false;
      const u = this.ensureBuffer(this.uniformBuf, CLEAR_UNIFORM_WORDS * 4, uniform, 'Clear uniform');
      this.uniformBuf = u.buffer; dirty ||= u.changed;
      const t = this.ensureBuffer(this.tileBuf, data.tileData.byteLength, storage, 'Clear tiles');
      this.tileBuf = t.buffer; dirty ||= t.changed;
      const p = this.ensureBuffer(this.primBuf, data.primitives.byteLength, storage, 'Clear primitives');
      this.primBuf = p.buffer; dirty ||= p.changed;
      const m = this.ensureBuffer(this.matBuf, data.materials.byteLength, storage, 'Clear materials');
      this.matBuf = m.buffer; dirty ||= m.changed;
      const s = this.ensureBuffer(this.surfaceBuf, data.surfaceHits.byteLength, storage, 'Clear surface grid');
      this.surfaceBuf = s.buffer; dirty ||= s.changed;
      let output = frame?.step.target.buffer;
      if (!output) {
        const r = this.ensureBuffer(this.radianceBuf, pixels * RADIANCE_PIXEL_BYTES, storage | GPUBufferUsage.COPY_SRC, 'Clear radiance');
        this.radianceBuf = output = r.buffer;
        dirty ||= r.changed;
      }
      const w = this.ensureBuffer(this.statsBuf, CLEAR_WORK_WORDS * 4, storage | GPUBufferUsage.COPY_SRC, 'Clear work stats');
      this.statsBuf = w.buffer; dirty ||= w.changed;
      if (!frame && !this.readbackBuf) {
        this.readbackBuf = this.device.createBuffer({
          label: 'Clear stats readback',
          size: CLEAR_WORK_WORDS * 4,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
      }
      this.device.queue.writeBuffer(this.tileBuf, 0, data.tileData);
      this.device.queue.writeBuffer(this.primBuf, 0, data.primitives);
      this.device.queue.writeBuffer(this.matBuf, 0, data.materials);
      this.device.queue.writeBuffer(this.surfaceBuf, 0, data.surfaceHits);
      if (dirty) this.group = undefined;
      if (frame || !this.group) {
        const buffers = [this.uniformBuf, this.tileBuf, this.primBuf, this.matBuf, this.surfaceBuf, output, this.statsBuf];
        const group = this.device.createBindGroup({
          layout: this.pipes.layout,
          entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
        });
        if (!frame) { this.group = group; return; }
        const { encoder, target } = frame.step;
        if (!frame.preserve) encoder.clearBuffer(output);
        this.device.queue.writeBuffer(this.uniformBuf, 0, clearUniformWords(data, 0, data.tileCount));
        const pass = encoder.beginComputePass({ label: 'Clear surface hits' });
        pass.setPipeline(this.pipes.surfaceHits);
        pass.setBindGroup(0, group);
        pass.dispatchWorkgroups(Math.ceil(data.width / 8), Math.ceil(data.height / 8));
        pass.end();
        target.markWritten();
      }
    }, gpuFault);
    if (!uploaded.ok) return uploaded;
    if (frame) return succeeded(data);
    this.pending = { packed: data, bands: scene.bands, channels: scene.channels, nextTile: 0, dispatches: 0 };
    return succeeded(data);
  }

  encodeSlice(encoder: GPUCommandEncoder): Result<{ readonly finished: boolean; readonly tileBatch: number }, ClearGpuFault> {
    const job = this.pending;
    if (!job || !this.group || !this.uniformBuf) return succeeded({ finished: true, tileBatch: 0 });
    const { packed } = job;
    const firstTile = job.nextTile;
    let tileBatch = 0;
    let work = 0;
    while (firstTile + tileBatch < packed.tileCount && tileBatch < MAX_CLEAR_TILES_PER_SLICE) {
      const nextWork = packed.tileWork[firstTile + tileBatch]!;
      if (tileBatch > 0 && work + nextWork > MAX_CLEAR_WORK_PER_SLICE) break;
      work += nextWork;
      tileBatch++;
    }
    const finished = firstTile + tileBatch >= packed.tileCount;
    const ran = attempt(() => {
      this.device.queue.writeBuffer(this.uniformBuf!, 0, clearUniformWords(packed, firstTile, tileBatch));
      const pass = encoder.beginComputePass({ label: 'Compose clear tiles' });
      pass.setBindGroup(0, this.group!);
      if (firstTile === 0) {
        pass.setPipeline(this.pipes.resetStats);
        pass.dispatchWorkgroups(1, 1, 1);
      }
      if (tileBatch > 0) {
        const groupsPerSide = Math.ceil(packed.tilePx / 8);
        pass.setPipeline(this.pipes.composeTile);
        pass.dispatchWorkgroups(tileBatch * groupsPerSide, groupsPerSide, 1);
      }
      pass.end();
      job.nextTile = firstTile + tileBatch;
      job.dispatches++;
      if (finished) {
        if (!this.mapping && this.readbackBuf && this.statsBuf) {
          encoder.copyBufferToBuffer(this.statsBuf, 0, this.readbackBuf, 0, CLEAR_WORK_WORDS * 4);
          this.copiedStats = true;
        }
        this.stats.pixels = packed.width * packed.height;
        this.stats.tiles = packed.tileCount;
        this.stats.passes = job.dispatches;
        this.completed = { packed, bands: job.bands, channels: job.channels };
        this.pending = undefined;
      }
    }, gpuFault);
    return ran.ok ? succeeded({ finished, tileBatch }) : ran;
  }

  submitted(): void {
    if (!this.copiedStats || this.mapping || !this.readbackBuf || this.destroyed) return;
    this.copiedStats = false;
    this.mapping = true;
    const buf = this.readbackBuf;
    heard(buf.mapAsync(GPUMapMode.READ).then(() => {
      if (this.destroyed) return;
      const words = new Uint32Array(buf.getMappedRange());
      this.stats.raySamples = words[0]!;
      this.stats.maxRaySamples = words[1]!;
      this.stats.interfaceCrossings = words[2]!;
      this.stats.volumeSteps = words[3]!;
      this.stats.refractionRays = words[4]!;
      this.stats.reflectionRays = words[5]!;
      this.stats.causticSamples = words[6]!;
      buf.unmap();
    }).finally(() => {
      this.mapping = false;
    }), 'Could not read clear pass work statistics');
  }

  destroy(): void {
    this.destroyed = true;
    this.uniformBuf?.destroy();
    this.tileBuf?.destroy();
    this.primBuf?.destroy();
    this.matBuf?.destroy();
    this.surfaceBuf?.destroy();
    this.radianceBuf?.destroy();
    this.statsBuf?.destroy();
    this.readbackBuf?.destroy();
    this.pending = this.completed = undefined;
  }
}
