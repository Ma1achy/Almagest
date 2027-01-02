import { attemptAsync, succeeded, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import { mark } from '../../../core/tape/start';
import { deadlineAction } from '../../../core/workers/deadline-action';
import { lastWords, noteRefused } from './recovery/last-words';

const AT_ONCE = 2;
// source: ESTIMATE, most programs are made in far less; one that takes longer gives up its place, so that two long ones never stand in the way of those behind them
const HOLDS_PLACE_MS = 500;
interface Program { readonly label: string; readonly askedMs: number; begunMs?: number; readyMs?: number; refused?: true }
// source: OURS, more programs than a page with every view open asks for
const MOST_PROGRAMS = 1000;
export const programs: Program[] = [];
export const shaders: { asked: number; made: number; onShaderProgress?: (label: string, made: boolean) => void } = { asked: 0, made: 0 };

export type PipelineFault = { kind: 'pipeline'; label: string; cause: unknown; message: string };
export type Compiled<T> = Result<T, PipelineFault>;

export async function compiled<T extends unknown[]>(tasks: [...{ [K in keyof T]: Promise<Compiled<T[K]>> }]): Promise<Compiled<T>> {
  const all = await Promise.all(tasks);
  const values: unknown[] = [];
  for (const entry of all) {
    if (!entry.ok) return entry;
    values.push(entry.value);
  }
  return succeeded(values as T);
}

class Maker {
  private waiting: (() => void)[] = [];
  private busy = 0;
  constructor(private readonly device: GPUDevice) {}
  async run<T>(label: string, make: (device: GPUDevice) => Promise<T>, urgent = false): Promise<Compiled<T>> {
    if (!shaders.asked) mark('first shader requested');
    shaders.asked++; shaders.onShaderProgress?.(label, false);
    const program: Program = { label, askedMs: profileMs() };
    if (programs.length < MOST_PROGRAMS) programs.push(program);
    if (urgent) this.busy++; else if (this.busy >= AT_ONCE) await new Promise<void>(go => this.waiting.push(go)); else this.busy++;
    program.begunMs = profileMs();
    let holds = true;
    const leave = () => {
      if (!holds) return;
      holds = false;
      const next = this.busy <= AT_ONCE ? this.waiting.shift() : undefined;
      if (next) next(); else this.busy--;
    }, long = deadlineAction(profileMs);
    long.at(profileMs() + HOLDS_PLACE_MS, leave);
    try {
      const result = await attemptAsync(() => make(this.device), (cause): PipelineFault => {
        const detail = lastWords(cause instanceof Error ? cause.message : String(cause));
        return { kind: 'pipeline', label, cause, message: `Pipeline ${label} failed: ${detail}` };
      });
      program.readyMs = profileMs();
      if (result.ok) mark('first shader ready');
      else { program.refused = true; noteRefused(result.error.message); }
      return result;
    } finally { long.cancel(); shaders.made++; shaders.onShaderProgress?.(label, true); leave(); }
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
