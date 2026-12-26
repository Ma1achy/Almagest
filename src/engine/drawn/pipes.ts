/** Pipelines of one part of the drawn stage. They are made in the background, in the engine's own queue (engine/gpu/pipelines.ts); a mode is drawn once all it needs are there, and until then the picture is shown. */
import { computePipeline, renderPipeline } from '../gpu/pipelines';

type Any = GPUComputePipeline | GPURenderPipeline;
export class Pipes<T extends Record<string, Any>> {
  private made?: T; /** Why they will never come. */ failed?: unknown;
  constructor(all: { [K in keyof T]: Promise<T[K]> }) {
    const names = Object.keys(all) as (keyof T)[]; void Promise.all(names.map(k => all[k])).then(p => { this.made = Object.fromEntries(names.map((k, i) => [k, p[i]])) as unknown as T; }, e => { this.failed = e; console.warn('Drawn modes: a shader failed.', e instanceof Error ? e.message : e); });
  }
  get ready() { return !!this.made; }
  /** Only when `ready`. */
  get all(): T { if (!this.made) throw new Error('Drawn pipelines are not made yet'); return this.made; }
}
export const compute = (device: GPUDevice, module: GPUShaderModule, label: string, entryPoint: string) => computePipeline(device, label, { label, layout: 'auto', compute: { module, entryPoint } });
/** A pass over the whole page into the canvas. */
export const sheet = (device: GPUDevice, module: GPUShaderModule, label: string, vs: string, fs: string, format: GPUTextureFormat) => renderPipeline(device, label, { label, layout: 'auto', vertex: { module, entryPoint: vs }, fragment: { module, entryPoint: fs, targets: [{ format }] } });
export const render = renderPipeline;
