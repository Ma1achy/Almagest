import { mark } from '../../core/start';
import { lastWords, noteRefused } from './last-words';

const AT_ONCE = 2;
export const shaders: { asked: number; made: number; onShaderProgress?: (label: string, made: boolean) => void } = { asked: 0, made: 0 };

class Maker {
  private waiting: (() => void)[] = [];
  private busy = 0;
  constructor(private readonly device: GPUDevice) {}
  async run<T>(label: string, make: (device: GPUDevice) => Promise<T>, urgent = false): Promise<T> {
    if (!shaders.asked) mark('first shader requested');
    shaders.asked++; shaders.onShaderProgress?.(label, false);
    if (urgent) this.busy++; else if (this.busy >= AT_ONCE) await new Promise<void>(go => this.waiting.push(go)); else this.busy++;
    try {
      const pipeline = await make(this.device);
      mark('first shader ready');
      return pipeline;
    } catch (error) {
      const text = `Pipeline ${label} failed: ${lastWords(error instanceof Error ? error.message : String(error))}`;
      noteRefused(text);
      throw new Error(text, { cause: error });
    } finally { shaders.made++; shaders.onShaderProgress?.(label, true); const next = this.busy <= AT_ONCE ? this.waiting.shift() : undefined; if (next) next(); else this.busy--; }
  }
}
const makers = new WeakMap<GPUDevice, Maker>();
const maker = (device: GPUDevice) => { let m = makers.get(device); if (!m) makers.set(device, m = new Maker(device)); return m; };

export const computePipeline = (device: GPUDevice, label: string, d: GPUComputePipelineDescriptor, urgent = false) => maker(device).run(label, x => x.createComputePipelineAsync(d), urgent);
export const renderPipeline = (device: GPUDevice, label: string, d: GPURenderPipelineDescriptor, urgent = false) => maker(device).run(label, x => x.createRenderPipelineAsync(d), urgent);

export function perDevice<T extends object>(make: (device: GPUDevice) => T): (device: GPUDevice) => T {
  const all = new WeakMap<GPUDevice, T>();
  return device => { let it = all.get(device); if (!it) all.set(device, it = make(device)); return it; };
}
