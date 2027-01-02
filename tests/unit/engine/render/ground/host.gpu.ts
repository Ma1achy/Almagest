import { attempt, failed, succeeded, unhandled, type Result } from '../../../../../src/core/result';
import { compiled, computePipeline, renderPipeline, type PipelineFault } from '../../../../../src/engine/render/gpu/pipelines.gpu';
import type { PackedAtlas } from './bounds';
import { summarizeGroundCounts, type GroundCounts } from './counts';
import { packGroundUniform, type GroundCamera, type GroundDebugView, type GroundWorldRecord } from './records';
import { groundBlitCode, groundConeCode, groundTraceCode } from './shader';

export type GroundHostFault =
  | PipelineFault
  | { readonly kind: 'ground-device'; readonly cause: unknown; readonly message: string }
  | { readonly kind: 'ground-limit'; readonly bytes: number; readonly limitBytes: number };

export function groundHostMessage(error: GroundHostFault): string {
  switch (error.kind) {
    case 'pipeline': return error.message;
    case 'ground-device': return error.message;
    case 'ground-limit': return `Ground atlas needs ${error.bytes} bytes (device limit ${error.limitBytes})`;
    default: return unhandled(error);
  }
}

interface GroundPipelines {
  readonly cone: GPUComputePipeline;
  readonly trace: GPUComputePipeline;
  readonly blit: GPURenderPipeline;
}

export interface GroundDispatchOptions {
  readonly useConeStart?: boolean;
  readonly useSubBlocks?: boolean;
  readonly debugView?: GroundDebugView;
}

function deviceError(cause: unknown): GroundHostFault {
  return { kind: 'ground-device', cause, message: `Ground GPU error: ${cause instanceof Error ? cause.message : String(cause)}` };
}

export interface GroundHostOptions {
  readonly depthFormat?: GPUTextureFormat;
}

export async function openGroundHost(
  device: GPUDevice,
  canvasFormat: GPUTextureFormat,
  options: GroundHostOptions = {},
): Promise<Result<GroundHost, GroundHostFault>> {
  const modules = attempt(() => ({
    cone: device.createShaderModule({ label: 'ground-cone', code: groundConeCode() }),
    trace: device.createShaderModule({ label: 'ground-trace', code: groundTraceCode() }),
    blit: device.createShaderModule({ label: 'ground-blit', code: groundBlitCode() }),
  }), deviceError);
  if (!modules.ok) return modules;

  const target: GPUColorTargetState = options.depthFormat
    ? {
        format: canvasFormat,
        blend: {
          color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
          alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        },
      }
    : { format: canvasFormat };

  const pipes = await compiled([
    computePipeline(device, 'ground-cone', { layout: 'auto', compute: { module: modules.value.cone, entryPoint: 'ground_cone_start' } }),
    computePipeline(device, 'ground-trace', { layout: 'auto', compute: { module: modules.value.trace, entryPoint: 'ground_trace' } }),
    renderPipeline(device, 'ground-blit', {
      label: 'ground-blit',
      layout: 'auto',
      primitive: { topology: 'triangle-list' },
      vertex: { module: modules.value.blit, entryPoint: 'ground_blit_vs' },
      fragment: { module: modules.value.blit, entryPoint: 'ground_blit_fs', targets: [target] },
      ...(options.depthFormat ? { depthStencil: { format: options.depthFormat, depthWriteEnabled: false, depthCompare: 'always' } } : {}),
    }),
  ]);
  if (!pipes.ok) return pipes;

  return succeeded(new GroundHost(device, {
    cone: pipes.value[0],
    trace: pipes.value[1],
    blit: pipes.value[2],
  }));
}

export class GroundHost {
  private uniformBuf?: GPUBuffer;
  private screenBuf?: GPUBuffer;
  private tableBuf?: GPUBuffer;
  private headsBuf?: GPUBuffer;
  private blocksBuf?: GPUBuffer;
  private heightsBuf?: GPUBuffer;
  private attrsBuf?: GPUBuffer;
  private sceneDataBuf?: GPUBuffer;
  private tileBuf?: GPUBuffer;
  private pixelBuf?: GPUBuffer;
  private pixelCount = 0;
  private tileCount = 0;
  private widthPx = 0;
  private heightPx = 0;
  private atlasPageCount = 0;
  lastCounts: GroundCounts | null = null;

  constructor(
    private readonly device: GPUDevice,
    private readonly pipes: GroundPipelines,
  ) {}

  get bytes(): number {
    return (this.uniformBuf?.size ?? 0)
      + (this.screenBuf?.size ?? 0)
      + (this.tableBuf?.size ?? 0)
      + (this.headsBuf?.size ?? 0)
      + (this.blocksBuf?.size ?? 0)
      + (this.heightsBuf?.size ?? 0)
      + (this.attrsBuf?.size ?? 0)
      + (this.sceneDataBuf?.size ?? 0)
      + (this.tileBuf?.size ?? 0)
      + (this.pixelBuf?.size ?? 0);
  }

  private ensureBuffer(
    current: GPUBuffer | undefined,
    byteLength: number,
    usage: GPUBufferUsageFlags,
    label: string,
  ): Result<GPUBuffer, GroundHostFault> {
    const size = Math.max(16, Math.ceil(byteLength / 16) * 16);
    const limit = Math.min(this.device.limits.maxBufferSize, this.device.limits.maxStorageBufferBindingSize);
    if (size > limit) return failed({ kind: 'ground-limit', bytes: size, limitBytes: limit });
    if (current && current.size >= size) return succeeded(current);
    return attempt(() => {
      const next = this.device.createBuffer({ label, size, usage });
      current?.destroy();
      return next;
    }, deviceError);
  }

  uploadAtlas(atlas: PackedAtlas): Result<void, GroundHostFault> {
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const table = this.ensureBuffer(this.tableBuf, atlas.table.byteLength, usage, 'ground-table');
    if (!table.ok) return table;
    const heads = this.ensureBuffer(this.headsBuf, atlas.heads.byteLength, usage, 'ground-heads');
    if (!heads.ok) return heads;
    const blocks = this.ensureBuffer(this.blocksBuf, atlas.blocks.byteLength, usage, 'ground-blocks');
    if (!blocks.ok) return blocks;
    const heights = this.ensureBuffer(this.heightsBuf, atlas.heights.byteLength, usage, 'ground-heights');
    if (!heights.ok) return heights;
    const attrs = this.ensureBuffer(this.attrsBuf, atlas.attrs.byteLength, usage, 'ground-attrs');
    if (!attrs.ok) return attrs;

    this.tableBuf = table.value;
    this.headsBuf = heads.value;
    this.blocksBuf = blocks.value;
    this.heightsBuf = heights.value;
    this.attrsBuf = attrs.value;
    this.atlasPageCount = atlas.pageCount;

    return attempt(() => {
      this.device.queue.writeBuffer(this.tableBuf!, 0, atlas.table);
      this.device.queue.writeBuffer(this.headsBuf!, 0, atlas.heads);
      this.device.queue.writeBuffer(this.blocksBuf!, 0, atlas.blocks);
      this.device.queue.writeBuffer(this.heightsBuf!, 0, atlas.heights);
      this.device.queue.writeBuffer(this.attrsBuf!, 0, atlas.attrs);
    }, deviceError);
  }

  uploadSceneData(sceneData: Float32Array<ArrayBuffer>): Result<void, GroundHostFault> {
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const buf = this.ensureBuffer(this.sceneDataBuf, Math.max(sceneData.byteLength, 144), usage, 'ground-scene-data');
    if (!buf.ok) return buf;
    this.sceneDataBuf = buf.value;
    return attempt(() => {
      this.device.queue.writeBuffer(this.sceneDataBuf!, 0, sceneData);
    }, deviceError);
  }

  encodeTrace(
    encoder: GPUCommandEncoder,
    world: GroundWorldRecord,
    camera: GroundCamera,
    options: GroundDispatchOptions = {},
  ): Result<void, GroundHostFault> {
    if (!this.tableBuf || !this.headsBuf || !this.blocksBuf || !this.heightsBuf || !this.attrsBuf) {
      return failed({ kind: 'ground-device', cause: null, message: 'Upload a ground atlas before tracing.' });
    }
    const useConeStart = options.useConeStart ?? true;
    const useSubBlocks = options.useSubBlocks ?? true;
    const debugView = options.debugView ?? 'full';
    const uni = packGroundUniform(world, camera, {
      useConeStart,
      useSubBlocks,
      debugView,
      pageCount: this.atlasPageCount,
      blockSide: 8,
    });
    const screen = new Uint32Array([camera.widthPx, camera.heightPx, 0, 0]);
    const tilesX = Math.ceil(camera.widthPx / 8);
    const tilesY = Math.ceil(camera.heightPx / 8);
    const tileCount = tilesX * tilesY;
    const pixelCount = camera.widthPx * camera.heightPx;

    if (!this.sceneDataBuf) {
      const emptyScene = new Float32Array(36);
      const uploadedScene = this.uploadSceneData(emptyScene);
      if (!uploadedScene.ok) return uploadedScene;
    }

    const uBuf = this.ensureBuffer(this.uniformBuf, uni.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'ground-uniform');
    if (!uBuf.ok) return uBuf;
    const sBuf = this.ensureBuffer(this.screenBuf, screen.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, 'ground-screen');
    if (!sBuf.ok) return sBuf;
    const tBuf = this.ensureBuffer(this.tileBuf, tileCount * 8, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, 'ground-tiles');
    if (!tBuf.ok) return tBuf;
    const pBuf = this.ensureBuffer(this.pixelBuf, pixelCount * 8, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, 'ground-pixels');
    if (!pBuf.ok) return pBuf;

    this.uniformBuf = uBuf.value;
    this.screenBuf = sBuf.value;
    this.tileBuf = tBuf.value;
    this.pixelBuf = pBuf.value;
    this.tileCount = tileCount;
    this.pixelCount = pixelCount;
    this.widthPx = camera.widthPx;
    this.heightPx = camera.heightPx;

    return attempt(() => {
      this.device.queue.writeBuffer(this.uniformBuf!, 0, uni);
      this.device.queue.writeBuffer(this.screenBuf!, 0, screen);
      const pass = encoder.beginComputePass({ label: 'ground-trace-pass' });
      if (useConeStart) {
        const coneGroup = this.device.createBindGroup({
          layout: this.pipes.cone.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.uniformBuf! } },
            { binding: 1, resource: { buffer: this.tableBuf! } },
            { binding: 2, resource: { buffer: this.headsBuf! } },
            { binding: 3, resource: { buffer: this.blocksBuf! } },
            { binding: 4, resource: { buffer: this.heightsBuf! } },
            { binding: 5, resource: { buffer: this.attrsBuf! } },
            { binding: 6, resource: { buffer: this.sceneDataBuf! } },
            { binding: 7, resource: { buffer: this.tileBuf! } },
          ],
        });
        pass.setPipeline(this.pipes.cone);
        pass.setBindGroup(0, coneGroup);
        pass.dispatchWorkgroups(Math.ceil(tileCount / 64));
      }

      const traceGroup = this.device.createBindGroup({
        layout: this.pipes.trace.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuf! } },
          { binding: 1, resource: { buffer: this.tableBuf! } },
          { binding: 2, resource: { buffer: this.headsBuf! } },
          { binding: 3, resource: { buffer: this.blocksBuf! } },
          { binding: 4, resource: { buffer: this.heightsBuf! } },
          { binding: 5, resource: { buffer: this.attrsBuf! } },
          { binding: 6, resource: { buffer: this.sceneDataBuf! } },
          { binding: 7, resource: { buffer: this.tileBuf! } },
          { binding: 8, resource: { buffer: this.pixelBuf! } },
        ],
      });
      pass.setPipeline(this.pipes.trace);
      pass.setBindGroup(0, traceGroup);
      pass.dispatchWorkgroups(Math.ceil(pixelCount / 64));
      pass.end();
    }, deviceError);
  }

  encodeBlit(pass: GPURenderPassEncoder): Result<void, GroundHostFault> {
    if (!this.screenBuf || !this.pixelBuf || !this.widthPx || !this.heightPx) {
      return failed({ kind: 'ground-device', cause: null, message: 'Trace a ground frame before blitting.' });
    }
    return attempt(() => {
      const group = this.device.createBindGroup({
        layout: this.pipes.blit.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.screenBuf! } },
          { binding: 1, resource: { buffer: this.pixelBuf! } },
        ],
      });
      pass.setPipeline(this.pipes.blit);
      pass.setBindGroup(0, group);
      pass.draw(3);
    }, deviceError);
  }

  recordTelemetry(pixels: Uint32Array): GroundCounts {
    this.lastCounts = summarizeGroundCounts(pixels);
    return this.lastCounts;
  }

  get frameSize(): readonly [number, number] {
    return [this.widthPx, this.heightPx];
  }

  get dispatchCounts(): { readonly tiles: number; readonly pixels: number } {
    return { tiles: this.tileCount, pixels: this.pixelCount };
  }

  destroy(): void {
    this.uniformBuf?.destroy();
    this.screenBuf?.destroy();
    this.tableBuf?.destroy();
    this.headsBuf?.destroy();
    this.blocksBuf?.destroy();
    this.heightsBuf?.destroy();
    this.attrsBuf?.destroy();
    this.sceneDataBuf?.destroy();
    this.tileBuf?.destroy();
    this.pixelBuf?.destroy();
  }
}
