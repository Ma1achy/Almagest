/**
 * The whole picture averaged over frames (picture-average.wgsl): after the scene is joined, before the telescope, in linear light, so that
 * neither the exposure nor the camera's noise enters its history. Point stars stay out of it.
 */
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import { jumped, type FlightFrames } from '../../core/camera';
import type { ObsState } from '../types';
import { MOTION_FLOATS, motionUniform, type ViewPose } from './motion';
import type { ReconOptions } from './options';

/** Settings that change only what comes after the scene's light. */
const AFTER = /^(film|display|look$|showAtRest$|tonemap|autoExposure|exposure|stackCount|metering|adaptation|preferHdr|detectorFrame|freezeDetector|gain|fullWell|readNoise|enableSaturation)/;
/** What a history is only good for: the same scene in the same bands. */
export const historyKey = (scene: string, obs: ObsState) =>
  scene + JSON.stringify(Object.entries(obs).filter(([k]) => !AFTER.test(k)).sort(([a], [b]) => a < b ? -1 : 1));

/**
 * Share of the history a stopped view still holds when `k` of its `all` samples are in its own mean: 1 at the first, which the history has
 * seen, and none with the last, so that the settled picture is the mean alone. Between them by the number of samples on either side.
 */
export function heldShare(k: number, all: number, past: number): number {
  const n = Math.max(0, Math.min(k, all) - 1);
  return (1 - n / (all - 1)) * past / (past + n);
}

export interface TaaView {
  pose: ViewPose; frames?: FlightFrames;
  /** The picture's place (cameraViewKey) and what its light depends on besides (historyKey). */
  view: string; key: string;
  /** Samples of the dust in the picture, of how many; the whole number when nothing refines. */
  samples: number; all: number;
  /** Counts the starts of that number: a new view, or finer dust under the same one. */
  starts: number;
  /** Solid angle of a pixel, in any unit: its light grows with it. */
  area: number;
}
export type TaaStep = { least: number; hold: boolean };

/** Which part a frame has in the average. No graphics in here. */
export class TaaClock {
  private last: TaaView | null = null;
  private seen = 0;
  private held = 1;
  reset(): void { this.last = null; }
  get past(): TaaView | null { return this.last; }
  /** `least`: share of the new frame, at least; 1: the frame alone. `hold`: nothing new came, the average stands. */
  step(now: TaaView, frames: number): TaaStep {
    const was = this.last, cut = !was || was.key !== now.key || was.pose.camera.width !== now.pose.camera.width || was.pose.camera.height !== now.pose.camera.height
      || jumped(was.pose.camera, now.pose.camera, now.frames);
    this.last = now;
    if (cut) { this.seen = 1; this.held = 1; return { least: 1, hold: false }; }
    if (was.view !== now.view || was.starts !== now.starts) {
      this.seen++; this.held = 1;
      return { least: Math.max(1 / this.seen, 1 / frames), hold: false };
    }
    const past = Math.min(this.seen, 2 * frames - 1), share = heldShare(now.samples, now.all, past);
    if (now.samples >= now.all) { this.held = 0; return { least: 1, hold: false }; }
    if (share >= this.held) return { least: 0, hold: true };
    const least = 1 - share / this.held;
    this.held = share;
    return { least, hold: false };
  }
}

export interface TaaPlanes {
  obs: GPUBuffer; scene: GPUBuffer; raster: GPUBuffer; tiles: GPUBuffer;
  /** The dust planes a, b and t. */
  dust: readonly GPUTextureView[];
  through: GPUTextureView; dist: GPUTextureView;
}

export class TemporalAA {
  readonly clock = new TaaClock();
  private pipes: { average: GPUComputePipeline; put: GPUComputePipeline } | null = null;
  private readonly uniform: GPUBuffer;
  private planes: GPUTexture[] = [];
  private groups: { average: GPUBindGroup; put: GPUBindGroup }[] = [];
  /** Which plane holds the average. */
  private at = 0;
  private step: TaaStep | null = null;
  private frame = 0;

  /** Its pipelines are there; until then the picture is drawn without it. */
  get ready(): boolean { return this.pipes !== null; }
  readonly made: Promise<void>;

  constructor(private readonly device: GPUDevice, code: string) {
    const module = device.createShaderModule({ code, label: 'picture average' });
    const pipe = (entryPoint: string) => computePipeline(device, `picture average ${entryPoint}`, { label: `picture average ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } });
    this.made = Promise.all([pipe('average'), pipe('put_back')]).then(([average, put]) => { this.pipes = { average, put }; });
    this.uniform = device.createBuffer({ label: 'picture average', size: 4 * (MOTION_FLOATS + 8), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  /** Buffers or planes were made again. */
  unbind(): void { this.groups = []; }
  /** No average is kept: the next frame stands alone. */
  reset(): void { this.clock.reset(); this.step = null; }
  /** Free the history. */
  shed(): boolean {
    const had = this.planes.length > 0;
    for (const t of this.planes) retire(this.device, t);
    this.planes = []; this.groups = [];
    this.reset();
    return had;
  }
  destroy(): void { this.shed(); this.uniform.destroy(); }

  prepare(now: TaaView, o: ReconOptions, width: number, height: number, stride: number, planes: TaaPlanes): void {
    if (this.planes[0]?.width !== width || this.planes[0].height !== height) {
      this.shed();
      this.planes = [0, 1].map(i => this.device.createTexture({ label: `picture average ${i}`, size: [width, height], format: 'r32uint',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }));
    }
    const was = this.clock.past;
    this.step = this.clock.step(now, o.frames);
    const { data, balls } = motionUniform(now.pose, this.step.least < 1 && was ? was.pose : now.pose);
    const u = new Float32Array(MOTION_FLOATS + 8);
    u.set(data);
    u.set([this.step.least, o.box, was ? now.area / was.area : 1, this.frame = (this.frame + 1) % 65536], MOTION_FLOATS);
    new Uint32Array(u.buffer).set([balls, stride], MOTION_FLOATS + 4);
    this.device.queue.writeBuffer(this.uniform, 0, u);
    if (this.groups.length) return;
    const { average, put } = this.pipes!, buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } });
    // Scene, raster and tiles; what the stars are told from.
    const both = [buffer(0, planes.obs), buffer(1, this.uniform), buffer(2, planes.scene), buffer(3, planes.raster), buffer(4, planes.tiles),
      { binding: 7, resource: planes.dust[2]! }, { binding: 8, resource: planes.through }];
    this.groups = [0, 1].map(i => ({
      average: this.device.createBindGroup({ layout: average.getBindGroupLayout(0), entries: [...both, { binding: 5, resource: planes.dust[0]! }, { binding: 6, resource: planes.dust[1]! },
        { binding: 9, resource: planes.dist }, { binding: 10, resource: this.planes[i]!.createView() }, { binding: 11, resource: this.planes[1 - i]!.createView() }] }),
      put: this.device.createBindGroup({ layout: put.getBindGroupLayout(0), entries: [...both, { binding: 10, resource: this.planes[1 - i]!.createView() }] }),
    }));
  }

  /** After `prepare`, once. */
  encode(enc: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites): void {
    const step = this.step;
    if (!step) return;
    this.step = null;
    const x = Math.ceil(this.planes[0]!.width / 8), y = Math.ceil(this.planes[0]!.height / 8);
    const pass = enc.beginComputePass({ timestampWrites });
    if (!step.hold) {
      pass.setPipeline(this.pipes!.average);
      pass.setBindGroup(0, this.groups[this.at]!.average);
      pass.dispatchWorkgroups(x, y);
      this.at = 1 - this.at;
    }
    // A frame that stands alone is already in the scene.
    if (step.least < 1) {
      pass.setPipeline(this.pipes!.put);
      pass.setBindGroup(0, this.groups[1 - this.at]!.put);
      pass.dispatchWorkgroups(x, y);
    }
    pass.end();
  }
}
