/**
 * A moving picture's march from few rays. Where the whole view would be marched for each picture (between the stars of a galaxy), only a
 * quarter or an eighth of the texels are, others each time; the rest is looked up in the picture before, dust and light each at its own depth
 * (march-history.wgsl). Blocks where that failed, or with small bright things, get all their rays from a fixed spare share (march-allot.wgsl).
 * At rest the whole march's own mean takes over by and by, and nothing of this is left in the picture.
 */
import { computePipeline } from '../gpu/pipelines';

export interface MarchHistoryOptions {
  /** One texel in so many is marched for each moving picture: 1 (off), 4 or 8. */
  one: number;
  /** Rays on top of that for the blocks that need them, as a share of all texels. */
  spare: number;
  /** Most pictures of a texel's own that are kept. */
  most: number;
}
export const MARCH_HISTORY: MarchHistoryOptions = { one: 1, spare: 1 / 16, most: 8 };

/** From a query value: 1, 4 or 8, or a JSON object of the options. Anything else leaves the default. */
export function marchHistoryOptions(q: string | null): MarchHistoryOptions {
  const o = { ...MARCH_HISTORY };
  if (!q) return o;
  let given: unknown;
  try { given = JSON.parse(q); } catch { return o; }
  const from = typeof given === 'number' ? { one: given } : given as Partial<MarchHistoryOptions> | null;
  if (typeof from !== 'object' || from === null) return o;
  if (from.one === 1 || from.one === 4 || from.one === 8) o.one = from.one;
  if (typeof from.spare === 'number' && from.spare >= 0 && from.spare <= 1) o.spare = from.spare;
  if (typeof from.most === 'number' && from.most >= 1 && from.most <= 64) o.most = from.most;
  return o;
}

/** Texels of a block, and of the cell in which the marched ones take turns. */
export const BLOCK = [32, 8] as const, CELL = 8;
/** Rays of a unit of the march (march/tiles.wgsl). */
export const UNIT_RAYS = 32;
const PAIRS = [0x11, 0x88, 0x22, 0x44], ONES = [0, 5, 6, 3, 4, 1, 2, 7];
/** The texels of a cell marched for picture n: bit x + 2 y. All of them once in every `one` pictures. */
export const cellMask = (one: number, n: number): number => one === 8 ? 1 << ONES[n % 8]! : one === 4 ? PAIRS[n % 4]! : 0xff;

/** Units a picture may use: every block's own and the spare ones, as whole rows of the march's tiles. 0: they do not fit. */
export function unitRows(w: number, h: number, o: MarchHistoryOptions, most: number): number {
  const blocks = Math.ceil(w / BLOCK[0]) * Math.ceil(h / BLOCK[1]), across = Math.ceil(w / 16), own = blocks * CELL / o.one;
  const rows = Math.min(Math.ceil((own + o.spare * CELL * blocks) / across), Math.floor(most / across));
  return rows * across >= own ? rows : 0;
}

/** Where the rays of picture n lie within their texels and steps: an even sequence also for every fourth or eighth of its members. */
export const sparseJitter = (n: number): [number, number, number] => [0.8191725134, 0.6710436067, 0.5497004779].map(a => (0.5 + a * (n % 4096)) % 1) as [number, number, number];

/** The march's observation (ObsUniform) and the origin in full precision. */
export interface MarchView { obs: Float32Array; origin: readonly number[] }
/** History of march-history.wgsl. `age`: of a picture before that was not made here, else 0. */
export function historyUniform(now: MarchView, was: MarchView, age: number, most: number, blocks: readonly [number, number], share: number): Float32Array<ArrayBuffer> {
  const view = ({ obs }: MarchView) => [12, 16, 20].flatMap((i, k) => [obs[i]!, obs[i + 1]!, obs[i + 2]!, obs[[3, 7, 49][k]!]!]);
  return Float32Array.of(...view(now), ...view(was), now.obs[26]!, was.obs[26]!, was.obs[29]! ? now.obs[29]! / was.obs[29]! : 1, age,
    ...[0, 1, 2].map(i => now.origin[i]! - was.origin[i]!), most, blocks[0], blocks[0] * blocks[1], 0, share);
}

export interface HistoryPipes { allot: GPUComputePipeline; resolve: GPUComputePipeline; rest: GPUComputePipeline; layout: GPUBindGroupLayout }
export async function historyPipes(dev: GPUDevice, code: { allot: string; history: string }): Promise<HistoryPipes> {
  const C = GPUShaderStage.COMPUTE;
  const tex = (binding: number, viewDimension: GPUTextureViewDimension = '2d'): GPUBindGroupLayoutEntry => ({ binding, visibility: C, texture: { sampleType: 'unfilterable-float', viewDimension } });
  const out = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, storageTexture: { access: 'write-only', format: 'rgba32float' } });
  const layout = dev.createBindGroupLayout({ label: 'march history', entries: [tex(0), tex(1), tex(2), tex(3), tex(4, '2d-array'), tex(5), out(6), out(7), out(8), out(9),
    { binding: 10, visibility: C, buffer: { type: 'uniform' } }, { binding: 11, visibility: C, buffer: { type: 'storage' } }] });
  const module = dev.createShaderModule({ code: code.history, label: 'march history' }), pipes = dev.createPipelineLayout({ bindGroupLayouts: [layout] });
  const make = (entryPoint: string) => computePipeline(dev, `march history, ${entryPoint}`, { layout: pipes, compute: { module, entryPoint } });
  const [allot, resolve, rest] = await Promise.all([
    computePipeline(dev, 'march history, allot', { layout: 'auto', compute: { module: dev.createShaderModule({ code: code.allot, label: 'march history, allot' }), entryPoint: 'allot' } }),
    make('resolve'), make('rest')]);
  return { allot, resolve, rest, layout };
}

export interface HistoryPlanes { a: GPUTextureView; b: GPUTextureView; t: GPUTextureView }

/** What one size of the march keeps between pictures. */
export class MarchHistory {
  private readonly was: GPUTexture;
  private readonly meta: [GPUTexture, GPUTexture];
  private readonly score: GPUBuffer;
  private readonly allotAt: GPUBuffer;
  private readonly at: GPUBuffer;
  private readonly blocks: [number, number];
  private groups: GPUBindGroup[] = [];
  private allotGroup: GPUBindGroup | null = null;
  private turn = 0;
  constructor(private readonly dev: GPUDevice, private readonly pipes: HistoryPipes, readonly w: number, readonly h: number) {
    this.blocks = [Math.ceil(w / BLOCK[0]), Math.ceil(h / BLOCK[1])];
    const n = this.blocks[0] * this.blocks[1], T = GPUTextureUsage, B = GPUBufferUsage;
    this.was = dev.createTexture({ label: 'march history, planes', size: [w, h, 3], format: 'rgba32float', usage: T.TEXTURE_BINDING | T.COPY_DST });
    this.meta = [0, 1].map(() => dev.createTexture({ label: 'march history, depths', size: [w, h], format: 'rgba32float', usage: T.TEXTURE_BINDING | T.STORAGE_BINDING })) as [GPUTexture, GPUTexture];
    this.score = dev.createBuffer({ label: 'march history, score', size: 4 * (2 * n + 2), usage: B.STORAGE | B.COPY_SRC });
    this.allotAt = dev.createBuffer({ label: 'march history, allot', size: 32, usage: B.UNIFORM | B.COPY_DST });
    this.at = dev.createBuffer({ label: 'march history, view', size: 144, usage: B.UNIFORM | B.COPY_DST });
  }
  destroy(): void { for (const x of [this.was, ...this.meta, this.score, this.allotAt, this.at]) x.destroy(); }
  /** The planes or the march's buffer were made anew. */
  unbind(): void { this.groups = []; this.allotGroup = null; }

  /** Keep the picture that is shown. */
  keep(enc: GPUCommandEncoder, shown: readonly (GPUTexture | GPUTexelCopyTextureInfo)[]): void {
    shown.forEach((t, z) => enc.copyTextureToTexture('texture' in t ? t : { texture: t }, { texture: this.was, origin: [0, 0, z] }, [this.w, this.h, 1]));
  }
  /** Say which rays are marched now: their units into the march's buffer, for `rows` rows of its tiles. */
  allot(enc: GPUCommandEncoder, work: GPUBuffer, tiles: number, rows: number, one: number): void {
    const n = this.turn;
    this.dev.queue.writeBuffer(this.allotAt, 0, Uint32Array.of(...this.blocks, rows * Math.ceil(this.w / 16), tiles, cellMask(one, n), Math.floor(n / one), Math.ceil(this.w / 4) * Math.ceil(this.h / 4), 0));
    this.allotGroup ??= this.dev.createBindGroup({ layout: this.pipes.allot.getBindGroupLayout(0), entries: [work, this.score, this.allotAt].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const p = enc.beginComputePass({ label: 'march history, allot' });
    p.setPipeline(this.pipes.allot); p.setBindGroup(0, this.allotGroup); p.dispatchWorkgroups(1); p.end();
  }
  /** This picture's place in the sequence of its rays. */
  get jitter(): [number, number, number] { return sparseJitter(this.turn); }
  /** The picture from the rays just marched and the one kept. */
  resolve(enc: GPUCommandEncoder, rays: HistoryPlanes, depth: GPUTextureView, out: HistoryPlanes, now: MarchView, was: MarchView, age: number, most: number): void {
    this.run(enc, this.pipes.resolve, 'march history', rays, depth, out, historyUniform(now, was, age, most, this.blocks, 0));
    this.turn++;
  }
  /** The resting view's mean, as far as `share`, over the picture kept when it stopped. */
  rest(enc: GPUCommandEncoder, mean: HistoryPlanes, depth: GPUTextureView, out: HistoryPlanes, view: MarchView, share: number): void {
    this.run(enc, this.pipes.rest, 'march history, rest', mean, depth, out, historyUniform(view, view, 0, 1, this.blocks, share));
  }
  private run(enc: GPUCommandEncoder, pipe: GPUComputePipeline, label: string, from: HistoryPlanes, depth: GPUTextureView, out: HistoryPlanes, uniform: Float32Array<ArrayBuffer>): void {
    // Once a picture: a resting mean is mixed in after its last round only.
    this.dev.queue.writeBuffer(this.at, 0, uniform);
    const k = this.turn % 2;
    this.groups[k] ??= this.dev.createBindGroup({ layout: this.pipes.layout, entries: [...[from.a, from.b, from.t, depth, this.was.createView({ dimension: '2d-array' }), this.meta[k]!.createView(), out.a, out.b, out.t, this.meta[1 - k]!.createView()]
      .map((resource, binding) => ({ binding, resource })), { binding: 10, resource: { buffer: this.at } }, { binding: 11, resource: { buffer: this.score } }] });
    const p = enc.beginComputePass({ label });
    p.setPipeline(pipe); p.setBindGroup(0, this.groups[k]!); p.dispatchWorkgroups(Math.ceil(this.w / 8), Math.ceil(this.h / 8)); p.end();
  }
}
