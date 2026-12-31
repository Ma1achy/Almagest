import { LOOKS, lookLevels, lookWeights, type LookId } from '../graph/looks';

const STEP_BYTES = 256;

interface Pipes { readonly first: GPUComputePipeline; readonly down: GPUComputePipeline; readonly up: GPUComputePipeline }
interface Given { readonly view: GPUBuffer; readonly flux: GPUBuffer; readonly meter: GPUBuffer; readonly look: GPUBuffer }

// source: Burt & Adelson (1983), glare and local contrast from one pyramid, down and back up
export class Pyramid {
  readonly sampler: GPUSampler;
  readonly sum: GPUTexture;
  readonly blur: GPUTexture;
  readonly spread: GPUTexture;
  private readonly steps: GPUBuffer;
  private readonly passes: readonly { pipe: GPUComputePipeline; group: GPUBindGroup; x: number; y: number }[];

  constructor(device: GPUDevice, pipes: Pipes, given: Given, id: LookId, width: number, height: number) {
    const levels = lookLevels(height), size = [Math.ceil(width / 2), Math.ceil(height / 2)], weights = lookWeights(LOOKS[id], height);
    const make = (label: string, mipLevelCount: number) => device.createTexture({ label, size, mipLevelCount, format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'nearest' });
    this.blur = make('Look blur', levels);
    this.spread = make('Look spread', levels);
    this.sum = make('Look sum', levels - 1);
    this.steps = device.createBuffer({ label: 'Look steps', size: STEP_BYTES * weights.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const flat = new Float32Array(STEP_BYTES / 4 * weights.length);
    for (let i = 0; i < weights.length - 1; i++) flat.set([weights[i]![0], weights[i + 1]![1], i === weights.length - 2 ? weights[i + 1]![0] : 0], STEP_BYTES / 4 * i);
    device.queue.writeBuffer(this.steps, 0, flat);

    const mip = (texture: GPUTexture, baseMipLevel: number) => texture.createView({ baseMipLevel, mipLevelCount: 1 });
    const buffer = (binding: number, held: GPUBuffer) => ({ binding, resource: { buffer: held } }), linear = { binding: 5, resource: this.sampler };
    const pass = (pipe: GPUComputePipeline, target: GPUTexture, level: number, entries: GPUBindGroupEntry[]) => ({
      pipe, group: device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...entries, { binding: 6, resource: mip(target, level) }] }),
      x: Math.ceil(Math.max(1, target.width >> level) / 8), y: Math.ceil(Math.max(1, target.height >> level) / 8),
    });
    const { blur, spread, sum, steps } = this, read = (level: number) => ({ binding: 10, resource: mip(spread, level) }), write = (level: number) => ({ binding: 11, resource: mip(spread, level) });
    this.passes = [
      pass(pipes.first, blur, 0, [buffer(0, given.view), buffer(1, given.flux), buffer(2, given.meter), buffer(7, given.look), write(0)]),
      ...Array.from({ length: levels - 1 }, (_, i) => pass(pipes.down, blur, i + 1, [{ binding: 3, resource: mip(blur, i) }, linear, read(i), write(i + 1)])),
      ...Array.from({ length: levels - 1 }, (_, k) => {
        const i = levels - 2 - k;
        return pass(pipes.up, sum, i, [{ binding: 3, resource: mip(blur, i) }, { binding: 9, resource: mip(blur, i + 1) }, { binding: 4, resource: i + 1 < levels - 1 ? mip(sum, i + 1) : mip(blur, i + 1) },
          linear, read(i + 1), buffer(7, given.look), { binding: 8, resource: { buffer: steps, offset: STEP_BYTES * i, size: 16 } }]);
      }),
    ];
  }

  encode(encoder: GPUCommandEncoder): void {
    const pass = encoder.beginComputePass({ label: 'Look pyramid' });
    for (const { pipe, group, x, y } of this.passes) {
      pass.setPipeline(pipe);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(x, y);
    }
    pass.end();
  }

  destroy(): void {
    this.steps.destroy();
    this.blur.destroy();
    this.spread.destroy();
    this.sum.destroy();
  }
}
