/**
 * Pipelines made in the background, a few at a time. Many at once hold up the browser's whole graphics process: on an M3 Pro an empty
 * submission waited 7.5 s behind the thirty or so that the start used to ask for in one go. One queue a device, first come, first made.
 */
import { mark } from '../../core/start';
import { lastWords, noteRefused } from './last-words';

const AT_ONCE = 2;
/** Asked for and there, on this page. */
export const shaders: { asked: number; made: number; onShaderProgress?: (label: string, made: boolean) => void } = { asked: 0, made: 0 };

class Maker {
  private waiting: (() => void)[] = [];
  private busy = 0;
  constructor(private readonly device: GPUDevice) {}
  /** `urgent`: a picture waits for it. It goes beside the others, not behind them. */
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

/** `label` names it in an error: context.ts looks for some of them. */
export const computePipeline = (device: GPUDevice, label: string, d: GPUComputePipelineDescriptor, urgent = false) => maker(device).run(label, x => x.createComputePipelineAsync(d), urgent);
export const renderPipeline = (device: GPUDevice, label: string, d: GPURenderPipelineDescriptor, urgent = false) => maker(device).run(label, x => x.createRenderPipelineAsync(d), urgent);

/** Made once a device, by what is asked first: for shaders that every new scene needs again. */
export function perDevice<T extends object>(make: (device: GPUDevice) => T): (device: GPUDevice) => T {
  const all = new WeakMap<GPUDevice, T>();
  return device => { let it = all.get(device); if (!it) all.set(device, it = make(device)); return it; };
}
