/**
 * Pipelines made in the background, a few at a time. Many at once hold up the browser's whole graphics process: on an M3 Pro an empty
 * submission waited 7.5 s behind the thirty or so that the start used to ask for in one go. One queue a device, first come, first made.
 */
const AT_ONCE = 2;

class Maker {
  private waiting: (() => void)[] = [];
  private busy = 0;
  constructor(private readonly device: GPUDevice) {}
  async run<T>(label: string, make: (device: GPUDevice) => Promise<T>): Promise<T> {
    if (this.busy >= AT_ONCE) await new Promise<void>(go => this.waiting.push(go)); else this.busy++;
    try { return await make(this.device); } catch (error) {
      throw new Error(`Pipeline ${label} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    } finally { const next = this.waiting.shift(); if (next) next(); else this.busy--; }
  }
}
const makers = new WeakMap<GPUDevice, Maker>();
const maker = (device: GPUDevice) => { let m = makers.get(device); if (!m) makers.set(device, m = new Maker(device)); return m; };

/** `label` names it in an error: context.ts looks for some of them. */
export const computePipeline = (device: GPUDevice, label: string, d: GPUComputePipelineDescriptor) => maker(device).run(label, x => x.createComputePipelineAsync(d));
export const renderPipeline = (device: GPUDevice, label: string, d: GPURenderPipelineDescriptor) => maker(device).run(label, x => x.createRenderPipelineAsync(d));
