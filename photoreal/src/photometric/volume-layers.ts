/**
 * Temporal average of the volume march in four depth layers
 * (shaders/photometric/volume-layers.wgsl). It takes one frame's layered
 * march and the camera, and writes the textures the raster reads.
 */

/** Pinhole view of one frame, in the obs uniform's convention (x right, y down, the scene at negative view z). */
export interface LayerCamera {
  /** Rows of the world-to-view rotation. */
  rows: readonly (readonly [number, number, number])[];
  /** World point on the view axis that depths are measured from (`shift` in front of the eye). */
  origin: readonly [number, number, number];
  cx: number;
  cy: number;
  focal: number;
  shift: number;
}

export interface LayerSettings {
  /** Longest history, in frames (at most 63). */
  frames: number;
  /** A history may hold (shear over the texels a frame that a layer's front and back slide apart) squared looks. */
  shear: number;
  /** How fast a texel gives way to its neighbours as noise explains more of their variance. */
  blur: number;
}

export const LAYER_DEFAULTS: LayerSettings = { frames: 32, shear: 0.6, blur: 2 };

/** Rows of the map from this camera's (x z, y z, z - shift) to the previous camera's, both about their own origins. */
export function previousFromCurrent(now: LayerCamera, past: LayerCamera): number[] {
  const sign = [1, 1, -1];
  const d = [0, 1, 2].map(k => now.origin[k]! - past.origin[k]!);
  return [0, 1, 2].flatMap(i => {
    const a = past.rows[i]!;
    const row = [0, 1, 2].map(j => sign[i]! * sign[j]! * [0, 1, 2].reduce((s, k) => s + a[k]! * now.rows[j]![k]!, 0));
    return [...row, sign[i]! * [0, 1, 2].reduce((s, k) => s + a[k]! * d[k]!, 0)];
  });
}

const PASSES = {
  depths: [0, 1, 2, 3, 13],
  gains: [0, 3, 4, 5, 8, 18],
  accumulate: [0, 3, 4, 5, 8, 9, 10, 17],
  shrink: [5, 21],
  soften: [9, 19, 21],
  resolve: [0, 5, 8, 9, 14, 15, 16, 17, 19, 20],
} as const;
type Pass = keyof typeof PASSES;

export class VolumeLayers {
  settings = { ...LAYER_DEFAULTS };
  private readonly pipes: Record<Pass, GPUComputePipeline>;
  private readonly uniform: GPUBuffer;
  private readonly sampler: GPUSampler;
  private size = [0, 0];
  /** Two histories in turn. */
  private history: GPUTexture[] = [];
  private depth?: GPUTexture;
  private gain?: GPUTexture;
  /** Neighbourhood means at half size, as gathered and softened. */
  private means: GPUTexture[] = [];
  private bgs = new Map<string, GPUBindGroup>();
  private bound: GPUTexture[] = [];
  private flip = 0;
  private frame = 0;
  private past?: LayerCamera;

  constructor(private readonly device: GPUDevice, readonly code: string) {
    const module = device.createShaderModule({ code, label: 'volume layers' });
    this.pipes = Object.fromEntries((Object.keys(PASSES) as Pass[]).map(entryPoint =>
      [entryPoint, device.createComputePipeline({ label: `layers ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } })])) as Record<Pass, GPUComputePipeline>;
    this.uniform = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  }

  /** Bytes of texture held. */
  get bytes(): number {
    return this.size[0]! * this.size[1]! * 2 * 4 * 8 + [...(this.depth ? [this.depth, this.gain!] : []), ...this.means].reduce((n, t) => n + t.width * t.height * t.depthOrArrayLayers * 8, 0);
  }

  /** No history: the next frame stands alone. */
  get empty(): boolean {
    return this.past === undefined;
  }

  /** Forget the history: the next frame starts again at one sample. */
  reset(): void {
    this.past = undefined;
  }

  destroy(): void {
    for (const t of this.history) t.destroy();
    this.depth?.destroy();
    this.gain?.destroy();
    for (const t of this.means) t.destroy();
    this.history = [];
    this.size = [0, 0];
    this.bgs.clear();
    this.reset();
  }

  private ensure(w: number, h: number): void {
    if (this.size[0] === w && this.size[1] === h) return;
    this.destroy();
    this.size = [w, h];
    const make = (format: GPUTextureFormat, size: number[], label: string) => this.device.createTexture({ label, size, format,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC });
    this.history = [0, 1].map(i => make('rg32uint', [w, h, 4], `layers history ${i}`));
    this.depth = make('rgba16float', [Math.ceil(w / 8), Math.ceil(h / 8), 2], 'layers depth');
    this.gain = make('rgba16float', [Math.ceil(w / 32), Math.ceil(h / 32), 3], 'layers gain');
    this.means = [0, 1].map(() => make('rgba16float', [Math.ceil(w / 2), Math.ceil(h / 2), 6], 'layers means'));
  }

  /**
   * Filter one march. `march` = knots, knots, layer tau, layer light;
   * `out` = knots, knots, (tau_V, emission). `scale` multiplied the light in
   * the march; keep it fixed while the history lives.
   */
  encode(pass: GPUComputePassEncoder, march: GPUTexture[], out: GPUTexture[], camera: LayerCamera,
    edges: readonly number[], kExt: readonly number[], scale: number): void {
    const { width: w, height: h } = march[2]!;
    this.ensure(w, h);
    const bound = [...march, ...out];
    if (bound.some((t, i) => t !== this.bound[i])) { this.bgs.clear(); this.bound = bound; }
    const s = this.settings, c = camera, p = this.past ?? camera;
    this.frame = (this.frame + 1) % 4096;
    this.device.queue.writeBuffer(this.uniform, 0, Float32Array.of(...previousFromCurrent(c, p),
      c.cx, c.cy, c.focal, c.shift, p.cx, p.cy, p.focal, p.shift, edges[0]!, edges[1]!, edges[2]!, scale,
      kExt[0]!, kExt[1]!, kExt[2]!, this.frame, s.frames, s.shear, s.blur, this.past ? 1 : 0));
    const old = this.history[this.flip]!, next = this.history[1 - this.flip]!;
    const [raw, soft] = this.means as [GPUTexture, GPUTexture];
    const run = (name: Pass, read: GPUTexture, x: number, y: number, size = 8, to = raw) => {
      const key = name + this.flip + this.means.indexOf(to);
      let bg = this.bgs.get(key);
      if (!bg) {
        const all: Record<number, GPUBindingResource> = { 0: { buffer: this.uniform }, 5: read.createView(), 8: this.depth!.createView(), 9: this.sampler,
          10: next.createView(), 13: this.depth!.createView(),
          17: this.gain!.createView(), 18: this.gain!.createView(),
          19: raw.createView(), 20: soft.createView(), 21: to.createView() };
        march.forEach((t, i) => { all[1 + i] = t.createView(); });
        out.forEach((t, i) => { all[14 + i] = t.createView(); });
        bg = this.device.createBindGroup({ layout: this.pipes[name].getBindGroupLayout(0),
          entries: PASSES[name].map(binding => ({ binding, resource: all[binding]! })) });
        this.bgs.set(key, bg);
      }
      pass.setPipeline(this.pipes[name]);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(x / size), Math.ceil(y / size));
    };
    run('depths', old, this.depth!.width, this.depth!.height);
    run('gains', old, this.gain!.width, this.gain!.height, 1);
    run('accumulate', old, w, h);
    run('shrink', next, raw.width, raw.height);
    run('soften', next, raw.width, raw.height, 8, soft);
    run('resolve', next, w, h);
    this.flip = 1 - this.flip;
    this.past = structuredClone(c) as LayerCamera;
  }
}
