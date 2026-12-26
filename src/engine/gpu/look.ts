import { computePipeline } from './pipelines';
import { FILM, GREY, filmK, type FilmUse } from '../camera/graph/film-curve';
import { filmOf, lookLevels, lookMatrix, lookWeights, type Look, type OldFilm, type whiteFor } from '../camera/graph/looks';

/** Floats of LookUniform (look-common.wgsl). */
export const LOOK_FLOATS = 80;
type White = ReturnType<typeof whiteFor>;

function setFilm(out: Float32Array, film: OldFilm) {
  film.mix.forEach((row, i) => out.set(row, 32 + 4*i));
  if (film.curve) { const { a, b, c, d, e, gain, wide } = film.curve; out.set([a, b, c, d, e, gain, Number(!!wide), 1], 44); } else out[12] = film.power;
}
/** `glareMost`: the most light a pixel gives to the glare, in units of white, 0 for all of it. `world`: what a world is seen in while the frame's light is a sun's, beside a look for galaxies. `lit`: the film curve for what a sun or a lamp lights (engine/body/develop.ts). */
export function lookUniform(look: Look | undefined, height: number, peak: number, white?: White, world?: Look, lit?: FilmUse & { metered?: boolean }, glareMost = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(LOOK_FLOATS);
  if (white) { white.matrix.forEach((row, i) => out.set(row, 20 + 4*i)); out[23] = white.auto ? 2 : 1; }
  if (!look) return out;
  const m = lookMatrix(look.white);
  m.forEach((row, i) => out.set(row, 4*i));
  const film = filmOf(look), beside = world && filmOf(world);
  if (look.even) out[35] = 1;
  out[63] = glareMost;
  if (film) { out[3] = 3; out[7] = peak; setFilm(out, film); return out; }
  if (world && beside) { setFilm(out, beside); lookMatrix(world.white).forEach((row, i) => out.set(row, 52 + 4*i)); out[55] = 1; if (world.even) out[59] = 1; }
  out[3] = 1 + look.rolloff;
  out[7] = peak;
  out[11] = look.glare;
  out.set([look.contrast, look.shoulder, look.chroma, look.chromaLimit,
    look.detail, look.edge, look.whiten, lookWeights(look, height)[0]![1]], 12);
  if (lit && lit.share > 0) {
    lookMatrix(FILM.white).forEach((row, i) => out.set([...row, [lit.share, FILM.contrast, filmK(FILM)][i]!], 64 + 4*i));
    // The last is 0 where the film is exposed by the look's own white and not by the meter of the lit subject.
    out.set([GREY*2**FILM.latitude, FILM.toe, FILM.glare, lit.metered === false ? 0 : GREY*2**lit.zone], 76);
  }
  return out;
}

/** Glare and local contrast of the developed looks: one image pyramid, down and back up. */
export class LookPass {
  readonly uniform: GPUBuffer;
  readonly sampler: GPUSampler;
  private pipes?: Record<'first' | 'down' | 'up', GPUComputePipeline>;
  private readonly steps: GPUBuffer;
  private readonly blank: GPUTexture;
  private blur?: GPUTexture;
  private sum?: GPUTexture;
  private passes: { pipe: GPUComputePipeline; group: GPUBindGroup; x: number; y: number }[] = [];
  private size = '';
  private weights = '';
  private last = '';
  private needed = false;
  version = 0;

  constructor(private readonly device: GPUDevice, private readonly code: () => string) {
    this.uniform = device.createBuffer({ label: 'look', size: 4*LOOK_FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.steps = device.createBuffer({ label: 'look steps', size: 256*16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'nearest' });
    this.blank = device.createTexture({ label: 'look, none', size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
  }

  /** Allocate for a look, or release the textures without one. True when the display must bind again. */
  prepare(look: Look | undefined, width: number, height: number, lit?: FilmUse): boolean {
    const sunGlare = lit && lit.share > 0 && FILM.glare;
    if (look && (filmOf(look) || (!look.glare && !look.detail && !sunGlare))) look = undefined;
    const size = look ? width+'x'+height : '';
    if (look) {
      const weights = lookWeights(look, height), flat = new Float32Array(64*weights.length);
      // Slot j sums level j (0 = half size) with the next one down.
      for (let j = 0; j < weights.length-1; j++)
        flat.set([weights[j]![0], weights[j+1]![1], j === weights.length-2 ? weights[j+1]![0] : 0], 64*j);
      const key = flat.join();
      if (key !== this.weights) { this.device.queue.writeBuffer(this.steps, 0, flat); this.version++; }
      this.weights = key;
    }
    if (size === this.size) return false;
    this.size = size;
    this.blur?.destroy();
    this.sum?.destroy();
    this.blur = this.sum = undefined;
    this.passes = [];
    if (look) {
      const levels = lookLevels(height), half: [number, number] = [Math.ceil(width/2), Math.ceil(height/2)];
      const make = (label: string, mipLevelCount: number) => this.device.createTexture({ label, size: half, mipLevelCount,
        format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING });
      this.blur = make('look blur', levels);
      this.sum = make('look sum', levels-1);
    }
    return true;
  }

  private plan(entryPoint: string, module: GPUShaderModule): GPUComputePipelineDescriptor { return { layout: 'auto', compute: { module, entryPoint } }; }
  private get module() { return this.device.createShaderModule({ code: this.code(), label: 'look' }); }
  /** On the spot, for who draws without having waited. */
  private compile() {
    const { module } = this, pipe = (entryPoint: string) => this.device.createComputePipeline(this.plan(entryPoint, module));
    return { first: pipe('first'), down: pipe('down'), up: pipe('up') };
  }
  /** In the background, before the first look is drawn. */
  async ready(): Promise<void> {
    if (this.pipes) return;
    const { module } = this, [first, down, up] = await Promise.all(['first', 'down', 'up'].map(e => computePipeline(this.device, `look ${e}`, this.plan(e, module), true)));
    this.pipes ??= { first: first!, down: down!, up: up! };
  }

  /** Bind groups follow the telescope's buffers, so rebuild them with the display's. */
  bind(obs: GPUBuffer, flux: GPUBuffer, meter: GPUBuffer): GPUBindGroupEntry[] {
    const { blur, sum } = this;
    this.passes = [];
    if (blur && sum) {
      const pipes = this.pipes ??= this.compile();
      const mip = (t: GPUTexture, baseMipLevel: number, mipLevelCount = 1) => t.createView({ baseMipLevel, mipLevelCount });
      const add = (pipe: GPUComputePipeline, t: GPUTexture, level: number, entries: GPUBindGroupEntry[]) => this.passes.push({
        pipe, group: this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0),
          entries: [...entries, { binding: 6, resource: mip(t, level) }] }),
        x: Math.ceil(Math.max(1, t.width >> level)/8), y: Math.ceil(Math.max(1, t.height >> level)/8),
      });
      const buffer = (binding: number, b: GPUBuffer) => ({ binding, resource: { buffer: b } });
      const linear = { binding: 5, resource: this.sampler };
      add(pipes.first, blur, 0, [buffer(0, obs), buffer(1, flux), buffer(2, meter), buffer(7, this.uniform)]);
      for (let i = 1; i < blur.mipLevelCount; i++) add(pipes.down, blur, i, [{ binding: 3, resource: mip(blur, i-1) }, linear]);
      for (let i = sum.mipLevelCount-1; i >= 0; i--) add(pipes.up, sum, i, [{ binding: 3, resource: mip(blur, i, 2) },
        { binding: 4, resource: i+1 < sum.mipLevelCount ? mip(sum, i+1) : mip(blur, i+1) }, linear, buffer(7, this.uniform),
        { binding: 8, resource: { buffer: this.steps, offset: 256*i, size: 16 } }]);
    }
    return [{ binding: 23, resource: { buffer: this.uniform } },
      { binding: 24, resource: sum ? mipZero(sum) : this.blank.createView() },
      { binding: 25, resource: blur ? mipZero(blur) : this.blank.createView() },
      { binding: 26, resource: this.sampler }];
  }

  write(look: Look | undefined, height: number, peak: number, white?: White, world?: Look, lit?: FilmUse & { metered?: boolean }, glareMost = 0) {
    const data = lookUniform(look, height, peak, white, world, lit, glareMost), key = data.join();
    this.needed = data[3]! <= 2.5 && !!(data[11] || data[16] || data[67] && data[78]);
    if (key !== this.last) { this.device.queue.writeBuffer(this.uniform, 0, data); this.version++; }
    this.last = key;
  }

  get active() { return this.needed && this.passes.length > 0; }
  /** No look in this frame: its passes were left out. `write` brings it back. */
  off() { this.write(undefined, 0, 1); }

  encode(enc: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites) {
    if (!this.active) return;
    const p = enc.beginComputePass({ timestampWrites });
    for (const { pipe, group, x, y } of this.passes) {
      p.setPipeline(pipe);
      p.setBindGroup(0, group);
      p.dispatchWorkgroups(x, y);
    }
    p.end();
  }

  destroy() {
    for (const r of [this.uniform, this.steps, this.blank, this.blur, this.sum]) r?.destroy();
  }
}

const mipZero = (t: GPUTexture) => t.createView({ baseMipLevel: 0, mipLevelCount: 1 });
