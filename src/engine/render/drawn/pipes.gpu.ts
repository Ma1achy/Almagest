import { heard, noteFault } from '../../../core/workers/spawn';
import { broken } from '../../../core/result';
import { compiled, type Compiled, computePipeline, renderPipeline } from '../gpu/pipelines.gpu';

type Any = GPUComputePipeline | GPURenderPipeline;
export class Pipes<T extends Record<string, Any>> {
  private made?: T;   failed?: unknown;
  constructor(all: { [K in keyof T]: Promise<Compiled<T[K]>> }) {
    const names = Object.keys(all) as (keyof T)[];
    heard(compiled(names.map(k => all[k])).then(result => {
      if (!result.ok) {
        this.failed = result.error;
        noteFault(result.error.message);
        return;
      }
      const made = {} as T;
      names.forEach((key, i) => { made[key] = result.value[i]!; });
      this.made = made;
    }), 'The drawn styles could not start');
  }
  get ready() { return !!this.made; }
  get all(): T { if (!this.made) broken('Drawn pipelines are not made yet'); return this.made; }
}
export const compute = (device: GPUDevice, module: GPUShaderModule, label: string, entryPoint: string) => computePipeline(device, label, { label, layout: 'auto', compute: { module, entryPoint } });
export const sheet = (device: GPUDevice, module: GPUShaderModule, label: string, vs: string, fs: string, format: GPUTextureFormat) => renderPipeline(device, label, { label, layout: 'auto', vertex: { module, entryPoint: vs }, fragment: { module, entryPoint: fs, targets: [{ format }] } });
export const render = renderPipeline;
