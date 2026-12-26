import type { FrameTelemetry, RenderResources } from './renderer';
import type { GpuContext } from './gpu/context';
import type { Host } from './hosts';

export interface PhotographFrame {
  args: Parameters<RenderResources['render']>;
  result?: FrameTelemetry;
}

export class Photograph implements Host<PhotographFrame> {
  readonly name = 'photograph';
  readonly needs = ['args'] as const;
  constructor(readonly resources: RenderResources, private readonly gpu: GpuContext) {}
  prepare() { return true; }
  draw(frame: PhotographFrame) {
    frame.result = this.resources.render(...frame.args);
    return !!frame.result && !frame.result.held;
  }
  get bytes() { return this.gpu.memory?.liveBytes ?? 0; }
  get chipMs() { return this.resources.lastGpuPassTimings?.gpuSpanMs ?? null; }
  destroy() { this.resources.dispose(); }
}
