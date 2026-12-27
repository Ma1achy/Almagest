import { broken } from '../../core/result';
import { computePipeline, renderPipeline } from '../gpu/pipelines.gpu';

type Any = GPUComputePipeline | GPURenderPipeline;
export class Pipes<T extends Record<string, Any>> {
  private made?: T;   failed?: unknown;
  constructor(all: { [K in keyof T]: Promise<T[K]> }) {
    const names = Object.keys(all) as (keyof T)[]; void Promise.all(names.map(k => all[k])).then(p => { this.made = Object.fromEntries(names.map((k, i) => [k, p[i]])) as unknown as T; }, e => { this.failed = e; console.warn('Drawn modes: a shader failed.', e instanceof Error ? e.message : e); });
  }
  get ready() { return !!this.made; }
  get all(): T { if (!this.made) broken('Drawn pipelines are not made yet'); return this.made; }
}
export const compute = (device: GPUDevice, module: GPUShaderModule, label: string, entryPoint: string) => computePipeline(device, label, { label, layout: 'auto', compute: { module, entryPoint } });
export const sheet = (device: GPUDevice, module: GPUShaderModule, label: string, vs: string, fs: string, format: GPUTextureFormat) => renderPipeline(device, label, { label, layout: 'auto', vertex: { module, entryPoint: vs }, fragment: { module, entryPoint: fs, targets: [{ format }] } });
export const render = renderPipeline;
