import { HALF_M, SHADE_FLOATS } from './index';

export interface StandingShade { readonly uniform: GPUBuffer; depth: GPUTexture; readonly sampler: GPUSampler }

export function shadeDepth(device: GPUDevice, side: number, layers: number = HALF_M.length): GPUTexture {
  return device.createTexture({ label: 'Things shade', format: 'depth32float', size: [side, side, layers], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
}
export function makeShade(device: GPUDevice, side: number): StandingShade {
  return {
    uniform: device.createBuffer({ label: 'Things shade', size: 4 * SHADE_FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
    depth: shadeDepth(device, side),
    sampler: device.createSampler({ label: 'Things shade', compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' }),
  };
}

export class ShadeBinding {
  private none?: StandingShade;
  constructor(private readonly device: GPUDevice) {}

  bind(pass: GPURenderPassEncoder, pipeline: GPURenderPipeline, group: number, standing: StandingShade | undefined): void {
    const { uniform, depth, sampler } = standing ?? (this.none ??= makeShade(this.device, 1));
    pass.setBindGroup(group, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(group), entries: [
      { binding: 0, resource: { buffer: uniform } }, { binding: 1, resource: depth.createView({ dimension: '2d-array' }) }, { binding: 2, resource: sampler },
    ] }));
  }

  destroy(): void {
    this.none?.uniform.destroy();
    this.none?.depth.destroy();
  }
}
