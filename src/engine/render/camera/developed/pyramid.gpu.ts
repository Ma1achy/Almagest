import { BEYOND_TEXELS } from '../graph/glare';
import { LOOKS, lookLevels, lookWeights, type LookId } from '../graph/looks';

const STEP_BYTES = 256;

interface Pipes { readonly first: GPUComputePipeline; readonly down: GPUComputePipeline; readonly up: GPUComputePipeline }
interface Given { readonly view: GPUBuffer; readonly flux: GPUBuffer; readonly meter: GPUBuffer; readonly look: GPUBuffer }

// source: Burt & Adelson (1983), glare and local contrast from one pyramid, down and back up
export class Pyramid {
  readonly sampler: GPUSampler;
  readonly sum: readonly GPUTexture[];
  readonly blur: readonly GPUTexture[];
  private readonly steps: GPUBuffer;
  private readonly passes: readonly { pipe: GPUComputePipeline; group: GPUBindGroup; x: number; y: number }[];

  constructor(device: GPUDevice, pipes: Pipes, given: Given, id: LookId, width: number, height: number) {
    const levels = lookLevels(height), sizes = Array.from({ length: levels }, (_, i) => [width, height].map(n => Math.ceil(n / 2 ** (i + 1)) + 2 * BEYOND_TEXELS)), weights = lookWeights(LOOKS[id], height);
    const make = (label: string, count: number) => sizes.slice(0, count).map(size => device.createTexture({ label, size, format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING }));
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'nearest' });
    this.blur = make('Look blur', levels);
    this.sum = make('Look sum', levels - 1);
    this.steps = device.createBuffer({ label: 'Look steps', size: STEP_BYTES * weights.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const flat = new Float32Array(STEP_BYTES / 4 * weights.length);
    for (let i = 0; i < weights.length - 1; i++) flat.set([weights[i]![0], weights[i + 1]![1], i === weights.length - 2 ? weights[i + 1]![0] : 0], STEP_BYTES / 4 * i);
    device.queue.writeBuffer(this.steps, 0, flat);

    const buffer = (binding: number, held: GPUBuffer) => ({ binding, resource: { buffer: held } }), linear = { binding: 5, resource: this.sampler };
    const pass = (pipe: GPUComputePipeline, target: GPUTexture, entries: GPUBindGroupEntry[]) => ({
      pipe, group: device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...entries, { binding: 6, resource: target.createView() }] }),
      x: Math.ceil(target.width / 8), y: Math.ceil(target.height / 8),
    });
    const { blur, sum, steps } = this;
    this.passes = [
      pass(pipes.first, blur[0]!, [buffer(0, given.view), buffer(1, given.flux), buffer(2, given.meter), buffer(7, given.look)]),
      ...Array.from({ length: levels - 1 }, (_, i) => pass(pipes.down, blur[i + 1]!, [{ binding: 3, resource: blur[i]!.createView() }, linear])),
      ...Array.from({ length: levels - 1 }, (_, k) => {
        const i = levels - 2 - k;
        return pass(pipes.up, sum[i]!, [{ binding: 3, resource: blur[i]!.createView() }, { binding: 9, resource: blur[i + 1]!.createView() }, { binding: 4, resource: (sum[i + 1] ?? blur[i + 1]!).createView() },
          linear, buffer(7, given.look), { binding: 8, resource: { buffer: steps, offset: STEP_BYTES * i, size: 16 } }]);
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
    for (const texture of [...this.blur, ...this.sum]) texture.destroy();
  }
}
