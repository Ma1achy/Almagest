import { LONG_OCTAVES, OCTAVES } from '../../../../../makers/land/sea/octaves';
import { attempt } from '../../../../../core/result';
import { computePipeline, type Compiled } from '../../../gpu/pipelines.gpu';
import type { SurfaceHitEncodeStep } from '../../../picture/screen.gpu';
import { UNIFORM_ALIGN_BYTES } from '../../../picture/work-bounds';
import lay from './lay.wgsl?raw';

const LABEL = 'Sea waves', CELLS = 64, LEVELS = 4, LAYERS = 4 * (OCTAVES + LONG_OCTAVES), GROUP = 8;

export class WaveSheets {
  private readonly held = new Map<string, { texture: GPUTexture; levels: GPUBuffer; revision: number }>();
  readonly sampler: GPUSampler;

  constructor(private readonly device: GPUDevice, readonly pipeline: Compiled<GPUComputePipeline>) {
    this.sampler = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  }

  static async open(device: GPUDevice) {
    const module = attempt(() => device.createShaderModule({ label: LABEL, code: lay }), cause => ({ kind: 'pipeline', label: LABEL, cause, message: 'Could not load the shader of the sea waves' } as const));
    return new WaveSheets(device, module.ok ? await computePipeline(device, LABEL, { label: LABEL, layout: 'auto', compute: { module: module.value, entryPoint: 'layWaves' } }) : module);
  }

  // source: rgba16float, eight bytes a texel and a third more for its levels
  get bytes() { return this.held.size * LAYERS * CELLS * CELLS * 8 * 85 / 64; }

  keep(keys: readonly string[]) {
    for (const [key, { texture, levels }] of this.held) if (!keys.includes(key)) { texture.destroy(); levels.destroy(); this.held.delete(key); }
  }

  view(encoder: GPUCommandEncoder, pipeline: GPUComputePipeline, volumes: NonNullable<SurfaceHitEncodeStep['volumes']>, key: string, revision: number): GPUTextureView {
    const { device } = this, stride = Math.max(UNIFORM_ALIGN_BYTES, device.limits.minUniformBufferOffsetAlignment);
    let held = this.held.get(key);
    if (!held) this.held.set(key, held = { revision: 0, levels: device.createBuffer({ label: LABEL, size: LEVELS * stride, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), texture: device.createTexture({ label: LABEL, format: 'rgba16float', size: [CELLS, CELLS, LAYERS], mipLevelCount: LEVELS,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING }) });
    const { texture, levels } = held;
    if (held.revision !== revision) {
      held.revision = revision;
      const words = new Uint32Array(LEVELS * stride / 4);
      for (let level = 0; level < LEVELS; level++) words.set([volumes.first(key), level], level * stride / 4);
      device.queue.writeBuffer(levels, 0, words);
      const pass = encoder.beginComputePass({ label: LABEL });
      pass.setPipeline(pipeline);
      for (let level = 0; level < LEVELS; level++) {
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer: levels, offset: level * stride, size: 16 } }, { binding: 1, resource: { buffer: volumes.buffer } },
          { binding: 2, resource: texture.createView({ dimension: '2d-array', baseMipLevel: level, mipLevelCount: 1 }) },
        ] }));
        const groups = Math.ceil((CELLS >> level) / GROUP);
        pass.dispatchWorkgroups(groups, groups, LAYERS);
      }
      pass.end();
    }
    return texture.createView({ dimension: '2d-array' });
  }

  destroy() { this.keep([]); }
}
