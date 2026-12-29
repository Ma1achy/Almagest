/**
 * The dust march averaged over frames, one depth layer at a time (dust-layers.wgsl): it takes one frame's layered march
 * (dust-layers-march.wgsl) and the motion since the last, and writes the planes the raster reads, in place of the 3 x 3 tent.
 */
import { retire } from '../gpu/retired';
import { computePipeline } from '../gpu/pipelines';
import { LayerRays, rayPipes, type RayPipes } from './rays';
import { MOTION_FLOATS, motionUniform, type ViewPose } from './motion';

/** Where layers 1 to 3 begin, scene units along a ray. */
export const LAYER_EDGES = [0.1, 0.35, 1.2] as const;
/** dust-layers-march.wgsl LY_LIGHT. */
const LIGHT = 2 ** -8;
export interface LayerSettings {
  /** Longest history, in frames (at most 63). */
  length: number;
  /** A history may hold (slip over the texels a frame that a layer's front and back slide apart) squared looks. */
  slip: number;
  /** How fast a texel gives way to its neighbours as noise explains more of what sets them apart. */
  blur: number;
  /** In motion one texel in so many is marched in a frame: 1, 4 or 8; and the share of all texels that is marched besides, where it is needed most. */
  one: number; spare: number;
}
/** Sample point of one frame: an additive (R3) sequence, even over any run of frames. */
export const layerJitter = (frame: number) => [0.8191725134, 0.6710436067, 0.5497004779].map(a => (0.5 + (frame % 4096) * a) % 1) as [number, number, number];

export const LAYER_PASSES = {
  depths: [0, 1, 3, 4, 13], gains: [0, 3, 4, 5, 8, 18], accumulate: [0, 3, 4, 5, 8, 9, 10, 17], shrink: [5, 21], soften: [9, 19, 21], compact: [0, 2, 4, 23, 24], resolve: [0, 5, 8, 9, 14, 15, 16, 17, 19, 20, 22, 25],
} as const;
type Pass = keyof typeof LAYER_PASSES;
export type LayerPipes = Record<Pass, GPUComputePipeline> & { rays: RayPipes };
export async function layerPipes(dev: GPUDevice, code: string, rays: string): Promise<LayerPipes> {
  const module = dev.createShaderModule({ code, label: 'dust layers' }), names = Object.keys(LAYER_PASSES) as Pass[];
  const made = await Promise.all(names.map(entryPoint => computePipeline(dev, `dust layers ${entryPoint}`, { label: `dust layers ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } })));
  return { ...Object.fromEntries(names.map((n, i) => [n, made[i]!])) as Record<Pass, GPUComputePipeline>, rays: await rayPipes(dev, rays) };
}
const HEAD = MOTION_FLOATS;

export class DustLayers {
  /** Each layer's own light in one frame, as the march writes it. */
  readonly light: GPUTexture;
  readonly rays: LayerRays;
  private readonly uniform: GPUBuffer;
  /** Two histories in turn. */
  private readonly history: GPUTexture[];
  private readonly compact: GPUTexture[];
  private readonly depth: GPUTexture; private readonly gain: GPUTexture; private readonly means: GPUTexture[];
  private readonly sampler: GPUSampler;
  private groups = new Map<string, GPUBindGroup>();
  private flip = 0; private frame = 0;
  private past: ViewPose | null = null; private key = '';

  constructor(private readonly dev: GPUDevice, private readonly w: number, private readonly h: number, private readonly pipes: LayerPipes,
    /** Knots in halves, compact light, and column by layer of one march; the planes drawn into. */
    private readonly march: readonly GPUTextureView[], private readonly out: readonly GPUTextureView[]) {
    const make = (label: string, format: GPUTextureFormat, size: number[]) => dev.createTexture({ label: `dust layers ${label}`, size, format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
    this.light = make('light', 'rgba32uint', [w, h]);
    this.rays = new LayerRays(dev, pipes.rays, w, h, this.light);
    this.history = [0, 1].map(i => make(`history ${i}`, 'rg32uint', [w, h, 4]));
    this.compact = [0, 1].map(i => make(`compact light ${i}`, 'rgba32float', [w, h]));
    this.depth = make('depth', 'rgba16float', [Math.ceil(w / 8), Math.ceil(h / 8), 2]);
    this.gain = make('gain', 'rgba16float', [Math.ceil(w / 32), Math.ceil(h / 32), 3]);
    this.means = [0, 1].map(i => make(`means ${i}`, 'rgba16float', [Math.ceil(w / 2), Math.ceil(h / 2), 6]));
    this.uniform = dev.createBuffer({ label: 'dust layers', size: 4 * (HEAD + 16), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  }
  private get all(): GPUTexture[] { return [this.light, ...this.history, ...this.compact, this.depth, this.gain, ...this.means]; }
  get bytes(): number { return this.w * this.h * (16 + 2 * 4 * 8 + 2 * 16) + [this.depth, this.gain, ...this.means].reduce((n, t) => n + 8 * t.width * t.height * t.depthOrArrayLayers, 0); }
  destroy(): void { this.rays.destroy(); retire(this.dev, ...this.all, this.uniform); }
  /** It holds a picture. */
  get begun(): boolean { return this.past !== null; }
  /** No history: the next frame stands alone. */
  reset(): void { this.past = null; }

  /**
   * One frame's march into the average, and the average into the planes. `key`: what the light depends on besides the camera. `area`: source
   * area of a pixel (flux_cfg.y). `kExt`: extinction of the three bands for each tau_V. `one`: a texel in so many was marched.
   */
  encode(enc: GPUCommandEncoder, pose: ViewPose, cut: boolean, key: string, area: number, kExt: readonly number[], s: LayerSettings, one = 1): void {
    if (cut || key !== this.key) this.reset();
    this.key = key;
    this.frame = (this.frame + 1) % 4096;
    const u = new Float32Array(HEAD + 16);
    u.set(motionUniform(pose, this.past ?? pose).data);
    u.set([...LAYER_EDGES, area / LIGHT, kExt[0]!, kExt[1]!, kExt[2]!, this.frame, s.length, s.slip, s.blur, this.past ? 1 : 0, one, this.rays.blocks[0], this.rays.blocks[0] * this.rays.blocks[1], 0], HEAD);
    this.dev.queue.writeBuffer(this.uniform, 0, u);
    this.past = pose;
    const old = this.history[this.flip]!, next = this.history[1 - this.flip]!, [raw, soft] = this.means as [GPUTexture, GPUTexture], pass = enc.beginComputePass({ label: 'dust layers' });
    const run = (name: Pass, read: GPUTexture, x: number, y: number, size = 8, to = raw) => {
      const id = `${name}${this.flip}${this.means.indexOf(to)}`;
      let bg = this.groups.get(id);
      if (!bg) {
        const all: Record<number, GPUBindingResource> = { 0: { buffer: this.uniform }, 4: this.light.createView(), 5: read.createView({ dimension: '2d-array' }), 8: this.depth.createView({ dimension: '2d-array' }), 9: this.sampler,
          10: next.createView({ dimension: '2d-array' }), 13: this.depth.createView({ dimension: '2d-array' }), 17: this.gain.createView({ dimension: '2d-array' }), 18: this.gain.createView({ dimension: '2d-array' }),
          19: raw.createView({ dimension: '2d-array' }), 20: soft.createView({ dimension: '2d-array' }), 21: to.createView({ dimension: '2d-array' }), 22: { buffer: this.rays.score },
          23: this.compact[this.flip]!.createView(), 24: this.compact[1 - this.flip]!.createView(), 25: this.compact[1 - this.flip]!.createView() };
        this.march.forEach((v, i) => { all[1 + i] = v; });
        this.out.forEach((v, i) => { all[14 + i] = v; });
        this.groups.set(id, bg = this.dev.createBindGroup({ label: `dust layers ${name}`, layout: this.pipes[name].getBindGroupLayout(0), entries: LAYER_PASSES[name].map(binding => ({ binding, resource: all[binding]! })) }));
      }
      pass.setPipeline(this.pipes[name]);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(x / size), Math.ceil(y / size));
    };
    run('depths', old, this.depth.width, this.depth.height);
    run('gains', old, this.gain.width, this.gain.height, 1);
    run('accumulate', old, this.w, this.h);
    run('shrink', next, raw.width, raw.height);
    run('soften', next, raw.width, raw.height, 8, soft);
    run('compact', next, this.w, this.h);
    run('resolve', next, this.w, this.h);
    pass.end();
    this.flip = 1 - this.flip;
  }
}
