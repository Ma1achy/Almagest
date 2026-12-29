import { computePipeline } from './pipelines';
import { FILM, GREY, filmK, type FilmUse } from '../../graph/film-curve';
import { filmMatrix } from '../observe/scene-exposure';
import { lensNumbers, lensWeights, type FilmLens } from '../../graph/film-lens';
import { filmOf, lookLevels, lookMatrix, lookWeights, type Look, type OldFilm, type whiteFor } from '../../graph/looks';

/** Floats of LookUniform (look-common.wgsl). */
export const LOOK_FLOATS = 88;
type White = ReturnType<typeof whiteFor>;

function setFilm(out: Float32Array, film: OldFilm) {
  film.mix.forEach((row, i) => out.set(row, 32 + 4*i));
  if (film.curve) { const { a, b, c, d, e, gain, wide, gamma } = film.curve; out.set([a, b, c, d, e, gain, wide ? 1 : gamma ? 6 : 0, 1], 44); }
  else if (film.print) out.set([...film.print.numbers, 0, 1, { print: 2, clear: 3, cine: 4, photo: 5, giant: 7, dark: 8 }[film.print.kind], 1], 44);
  else out[12] = film.power;
}
/** The film of a world with its own colours; `how`: 1 by the share the meter follows, 2 whole. */
function setWorld(out: Float32Array, world: Look, film: OldFilm, how: 1 | 2) {
  setFilm(out, film); filmMatrix(world).forEach((row, i) => out.set(row, 52 + 4*i));
  out[55] = how; out[59] = world.even ? 1.5 - (film.corners ?? 0) : 0; out[63] = film.night ?? 0;
}
/** Levels of the pyramid. An old film's glare went wider than that of the looks: two more, as far as the picture has them. */
const pyramid = (height: number, lens?: FilmLens) => lookLevels(height) + (lens ? Math.max(0, Math.min(2, Math.floor(Math.log2(height / 2)) + 1 - lookLevels(height))) : 0);
/** `world`: what a world is seen in while the frame's light is a sun's, beside a look for galaxies. `lit`: the film curve for what a sun or a lamp lights (body/develop.ts). `thrown`: the telescope has thrown light about already, so an old film's lens adds none. */
export function lookUniform(look: Look | undefined, height: number, peak: number, white?: White, world?: Look, lit?: FilmUse & { metered?: boolean }, thrown = false): Float32Array<ArrayBuffer> {
  const out = new Float32Array(LOOK_FLOATS);
  if (white) { white.matrix.forEach((row, i) => out.set(row, 20 + 4*i)); out[23] = white.auto ? 2 : 1; }
  if (!look) return out;
  const m = lookMatrix(look.white);
  m.forEach((row, i) => out.set(row, 4*i));
  const film = filmOf(look), beside = world && filmOf(world);
  if (look.even) out[35] = 1;
  const { lens } = film ?? beside ?? {}; if (lens) out.set(lensNumbers(lens, height, pyramid(height, lens), thrown ? 0 : lens.glare), 80);
  if (film) { out[3] = 3; out[7] = peak; if (film.curve || film.print) setWorld(out, look, film, 2); else setFilm(out, film); return out; }
  if (world && beside) setWorld(out, world, beside, 1);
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

  constructor(private readonly device: GPUDevice, private readonly code: () => string) {
    this.uniform = device.createBuffer({ label: 'look', size: 4*LOOK_FLOATS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.steps = device.createBuffer({ label: 'look steps', size: 256*16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'nearest' });
    this.blank = device.createTexture({ label: 'look, none', size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
  }

  /** Allocate for a look, or release the textures without one. True when the display must bind again. */
  prepare(look: Look | undefined, width: number, height: number, world?: Look): boolean {
    const lens = look && (filmOf(look) ?? (world && filmOf(world)))?.lens, levels = pyramid(height, lens), size = look ? width+'x'+height+(lens ? '+' : '') : '';
    if (look) {
      const own = lookWeights(look, height), weights = Array.from({ length: levels }, (_, i) => own[i] ?? [0, 0] as const), film = lens && lensWeights(lens, height, levels), flat = new Float32Array(64*levels), far = film ? 1/Math.max(1-film.stays, 1e-6) : 0;
      // Slot j sums level j (0 = half size) with the next one down.
      for (let j = 0; j < weights.length-1; j++)
        flat.set([weights[j]![0], weights[j+1]![1], j === levels-2 ? weights[j+1]![0] : 0, Number(j === levels-2),
          ...film ? [far*film.weights[j]!, j === levels-2 ? far*film.weights[j+1]! : 0] : []], 64*j);
      const key = flat.join();
      if (key !== this.weights) this.device.queue.writeBuffer(this.steps, 0, flat);
      this.weights = key;
    }
    if (size === this.size) return false;
    this.size = size;
    this.blur?.destroy();
    this.sum?.destroy();
    this.blur = this.sum = undefined;
    this.passes = [];
    if (look) {
      const half: [number, number] = [Math.ceil(width/2), Math.ceil(height/2)];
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
        { binding: 8, resource: { buffer: this.steps, offset: 256*i, size: 32 } }, buffer(2, meter)]);
    }
    return [{ binding: 23, resource: { buffer: this.uniform } },
      { binding: 24, resource: sum ? mipZero(sum) : this.blank.createView() },
      { binding: 25, resource: blur ? blur.createView() : this.blank.createView() },
      { binding: 26, resource: this.sampler }];
  }

  write(look: Look | undefined, height: number, peak: number, white?: White, world?: Look, lit?: FilmUse & { metered?: boolean }, thrown = false) {
    const data = lookUniform(look, height, peak, white, world, lit, thrown), key = data.join();
    if (key !== this.last) this.device.queue.writeBuffer(this.uniform, 0, data);
    this.last = key;
  }

  get active() { return this.passes.length > 0; }
  /** No look in this frame: its passes were left out. `write` brings it back. */
  off() { this.device.queue.writeBuffer(this.uniform, 0, lookUniform(undefined, 0, 1)); this.last = ''; }

  encode(enc: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites) {
    if (!this.passes.length) return;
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
