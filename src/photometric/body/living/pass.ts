/** The trace with a living planet in it, and the passes before it. Made with the first such planet: a scene without one holds none of this. */
import { computePipeline } from '../../gpu/pipelines';
import type { CameraState, FlightFrames } from '../../../core/camera';
import type { Bands, BodyFrame } from '../frame';
import type { V3 } from '../light';
import type { BodyScene, Sphere } from '../scene';
import { convert, convertVector, PC_PER_KM } from '../../../core/frames';
import { cameraFocalPx, cameraPlace } from '../../../core/camera';
import { seconds } from '../../../universe/clock';
import { viewAxes } from '../frame';
import { LivingClouds } from './clouds';
import { LivingWaves } from './waves';
import { LivingStore, isAlive } from './living';
import { wet } from './record';

export class LivingPass {
  readonly store: LivingStore;
  private made?: GPUComputePipeline;
  readonly clouds: LivingClouds; readonly waves: LivingWaves; private sea?: GPUBindGroup;
  /** Group 2 of the trace, by the parity of the clouds' frame. */
  private bgs: (GPUBindGroup | undefined)[] = []; private showing = false;
  constructor(private readonly device: GPUDevice, private readonly code: () => string, onMap: () => void) { this.store = new LivingStore(device, onMap); this.clouds = new LivingClouds(device, this.store, onMap); this.waves = new LivingWaves(device, onMap); }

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

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, air: () => Float32Array, airKey: string, ground: V3): void {
    const s = this.store, ball = s.ball, p = ball?.planet, was = this.showing;
    this.showing = false;
    if (ball && p && s.globe && wet(p) && p.clouds !== 'off' && ball.air) {
      const solid = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${ball.id}`)!.ground, k = solid.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), solid).offset.map(x => x * k) as V3, far = Math.hypot(...eye), axes = viewAxes(camera, frames, solid);
      const star = f.order[f.sourceRow[0]!]!, to = convertVector(star.position.map((x, i) => x - ball.position[i]!) as V3, scene.frame, solid), l = Math.hypot(...to), minus = (v: V3) => v.map(x => -x) as V3;
      // Clouds count for nothing where the planet is a few pixels wide.
      if (ball.radiusM / 1e3 / far * cameraFocalPx(camera) > 6) {
        if (this.clouds.update(p, s.globe, ball.radiusM, { at: eye.map(x => x / far) as V3, altKm: far - ball.radiusM / 1e3, right: axes[0]!, up: minus(axes[1]!), fwd: minus(axes[2]!), focalPx: cameraFocalPx(camera), width: camera.width, height: camera.height, sun: to.map(x => x / l) as V3, hours: seconds(scene.time) / 3600 }, air, airKey, ground)) this.showing = true;
        this.showing = this.clouds.ready && !!this.clouds.passes;
        if (this.showing) this.device.queue.writeBuffer(s.suns, 0, this.clouds.suns(axes));
      }
    }
    if (was !== this.showing || this.drawn !== this.clouds.passes) { this.bgs = []; this.drawn = this.clouds.passes; }
    s.write(scene, camera, frames, f, bands, this.showing, ball && p && s.globe && wet(p) && p.waves !== 'off' ? this.waves.update(p, s.globe, ball, scene, camera, frames) : null);
    if (this.waves.changed) { this.waves.changed = false; this.sea = undefined; }
    Object.assign(globalThis, { __livingReady: !this.waves.building && (!ball || !s.waiting && !(this.showing || p && wet(p) && p.clouds !== 'off' && ball.air) || !this.clouds.settling), __livingSeen: this.clouds.seen && !this.waves.building });
  }
  private drawn: unknown = null;
  /** Bound with the trace as its third group. */
  get group(): GPUBindGroup {
    const s = this.store, k = this.showing ? this.clouds.number & 1 : 0, planes = this.showing ? this.clouds.passes!.history(this.clouds.number) : s.blank, sun = this.showing ? this.clouds.passes!.sunDepth : s.blank.sun;
    return this.bgs[k] ??= this.device.createBindGroup({ label: 'living', layout: this.pipe.getBindGroupLayout(2), entries: [
      { binding: 0, resource: { buffer: s.uniform } }, { binding: 1, resource: s.wrap }, { binding: 2, resource: s.weather.createView({ dimension: '2d-array' }) }, { binding: 3, resource: s.tab.createView() },
      { binding: 4, resource: planes.cloud.createView() }, { binding: 5, resource: planes.place.createView() }, { binding: 6, resource: sun.createView() }, { binding: 7, resource: { buffer: s.suns } },
    ] });
  }
  /** And as its fourth. */
  get seaGroup(): GPUBindGroup { return this.sea ??= this.device.createBindGroup({ label: 'living sea', layout: this.pipe.getBindGroupLayout(3), entries: this.waves.entries() }); }
  encode(enc: GPUCommandEncoder, between?: () => void): void { this.waves.encode(enc); if (this.showing) this.clouds.encode(enc, between); }
  destroy(): void { this.waves.destroy(); this.clouds.destroy(); this.store.destroy(); }
}
