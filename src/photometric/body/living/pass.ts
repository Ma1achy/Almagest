/** The trace with a living planet in it, and the passes before it. Made with the first such planet: a scene without one holds none of this. */
import { computePipeline } from '../../gpu/pipelines';
import type { CameraState, FlightFrames } from '../../../core/camera';
import type { Bands, BodyFrame } from '../frame';
import type { V3 } from '../light';
import type { BodyScene, Sphere } from '../scene';
import { LivingStore, isAlive } from './living';
import { wet } from './record';

export class LivingPass {
  readonly store: LivingStore;
  private made?: GPUComputePipeline;
  private bg: GPUBindGroup | null = null;
  constructor(private readonly device: GPUDevice, private readonly code: () => string, onMap: () => void) { this.store = new LivingStore(device, onMap); }

  private get plan(): GPUComputePipelineDescriptor {
    return { label: 'body trace, living', layout: 'auto', compute: { module: this.device.createShaderModule({ code: this.code(), label: 'body trace, living' }), entryPoint: 'body_trace' } };
  }
  get pipe(): GPUComputePipeline { return this.made ??= this.device.createComputePipeline(this.plan); }
  get compiled() { return !!this.made; }
  async compile(): Promise<void> { if (!this.made) { const p = await computePipeline(this.device, 'body trace, living', this.plan); this.made ??= p; } }

  /** Share of light the whole planet sends back, with its sea and clouds: what it has as a point, and what lights its air from below. `ground`: of its land. */
  static mean(s: Sphere, ground: V3): V3 {
    if (!isAlive(s)) return ground;
    const p = s.planet, sea = wet(p) ? p.water : 0, cloud = wet(p) && p.clouds !== 'off' ? 0.5 : 0;
    return ground.map(g => (1 - cloud) * ((1 - sea) * g + sea * 0.06) + cloud * 0.55) as V3;
  }

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands): void {
    this.store.write(scene, camera, frames, f, bands, false, false);
  }
  /** Bound with the trace as its third group. */
  get group(): GPUBindGroup {
    const s = this.store;
    return this.bg ??= this.device.createBindGroup({ label: 'living', layout: this.pipe.getBindGroupLayout(2), entries: [
      { binding: 0, resource: { buffer: s.uniform } }, { binding: 1, resource: s.wrap }, { binding: 2, resource: s.weather.createView({ dimension: '2d-array' }) }, { binding: 3, resource: s.tab.createView() },
      { binding: 4, resource: s.blank.cloud.createView() }, { binding: 5, resource: s.blank.place.createView() }, { binding: 6, resource: s.blank.sun.createView() }, { binding: 7, resource: { buffer: s.suns } },
    ] });
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void { void enc; void between; }
  destroy(): void { this.store.destroy(); }
}
