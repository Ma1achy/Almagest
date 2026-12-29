/**
 * Pages of cloud columns on the chip: the page pass of cloud/planet-clouds-4 (column.wgsl; ours in it: it leaves out what is grown, as the old program's columns do) in tiles. What it reads of the weather comes from
 * the core (core/src/door.rs `inputs`), and the core's own `columns` are what it is held against.
 */
import law from './column.wgsl?raw';
import entry from './tiles.wgsl?raw';
import { computePipeline } from '../../photometric/gpu/pipelines';

export type V3 = readonly [number, number, number];
/** Numbers of a column; of the fine weather page at a texel, and with the land under it as the core hands them over. */
export const COLUMN = 24, FINE = 37, INPUTS = FINE + 4;
/** Texels across a tile. */
export const TILE = 32;
export const columnCode = () => `${law}\n${entry}`;
export interface PageAt { c: V3; /** half its width, km */ half: number; size: number; radiusKm: number; hours: number; /** Heaps, and storms, as far as `km` about `c` are grown in voxels: the page leaves them out (core/src/door.rs `leave`) */ heaps?: Grown; storms?: Grown }
export interface Grown { c: V3; km: number }

interface Birth { age: number; w: number; id: number }
/** Two generations of a pattern live at any time (weather.rs `generations`). */
export function generations(hours: number, life: number): [Birth, Birth] {
  const h = life / 2, k = Math.floor(hours / h + 1e-9), one = (i: number): Birth => { const age = Math.max(hours - i * h, 0); return { age, w: Math.sin(Math.PI * age / life), id: i }; };
  return [one(k - 1), one(k)];
}
/** Struct Page of column.wgsl, as `wgsl` of the old views.rs fills it. */
export function pageWords(p: PageAt): ArrayBuffer {
  const b = new ArrayBuffer(192), f = new Float32Array(b), i = new Int32Array(b), [x, y, z] = p.c, r = Math.max(Math.hypot(x, y), 1e-9), e: V3 = [-y / r, x / r, 0], n: V3 = [y * e[2] - z * e[1], z * e[0] - x * e[2], x * e[1] - y * e[0]], day = generations(p.hours, 24), young = generations(p.hours, 6);
  f.set([...p.c, 2 * p.half / p.size, ...e, p.radiusKm, ...n]); i[11] = p.size;
  f.set(day.flatMap(g => [g.age, g.w]), 12); i.set([...day, ...young].map(g => g.id), 16); f.set(young.flatMap(g => [g.age, g.w]), 20);
  f.set([2.6, 1.7, 1, 0.6, 0.35].map(l => p.hours / l), 24);
  if (p.heaps) f.set([...p.heaps.c, p.heaps.km], 40); if (p.storms) f.set([...p.storms.c, p.storms.km], 44);
  return b;
}
/** The core's numbers of a tile, 41 a texel, parted as the pass reads them. */
export function parted(inputs: Float32Array): { fine: Float32Array<ArrayBuffer>; land: Float32Array<ArrayBuffer> } {
  const n = inputs.length / INPUTS, fine = new Float32Array(n * FINE), land = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { fine.set(inputs.subarray(k * INPUTS, k * INPUTS + FINE), k * FINE); land.set(inputs.subarray(k * INPUTS + FINE, (k + 1) * INPUTS), k * 4); }
  return { fine, land };
}

export class ColumnPass {
  private constructor(private readonly device: GPUDevice, private readonly pipe: GPUComputePipeline) {}
  static async make(device: GPUDevice): Promise<ColumnPass> { return new ColumnPass(device, await computePipeline(device, 'cloud columns', { label: 'cloud columns', layout: 'auto', compute: { module: device.createShaderModule({ label: 'cloud columns', code: columnCode() }), entryPoint: 'tiles' } })); }
  /** One tile, read back: 24 numbers a texel. `inputs`: of the same texels, from the core. */
  async tile(p: PageAt, x: number, y: number, inputs: Float32Array): Promise<Float32Array<ArrayBuffer>> {
    const d = this.device, U = GPUBufferUsage, own: GPUBuffer[] = [], put = (data: ArrayBuffer | Float32Array<ArrayBuffer>, usage: number) => { const b = d.createBuffer({ label: 'cloud columns', size: data.byteLength, usage: usage | U.COPY_DST }); d.queue.writeBuffer(b, 0, data); own.push(b); return b; };
    const { fine, land } = parted(inputs), size = TILE * TILE * COLUMN * 4, out = d.createBuffer({ label: 'cloud columns', size, usage: U.STORAGE | U.COPY_SRC }), back = d.createBuffer({ label: 'cloud columns back', size, usage: U.COPY_DST | U.MAP_READ }); own.push(out, back);
    const buffers: [number, GPUBuffer][] = [[0, put(pageWords(p), U.UNIFORM)], [1, put(fine, U.STORAGE)], [2, put(land, U.STORAGE)], [3, out], [6, put(new Uint32Array([x, y, TILE, 0]).buffer, U.UNIFORM)]];
    const bind = d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: buffers.map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
    const enc = d.createCommandEncoder({ label: 'cloud columns' }), run = enc.beginComputePass({ label: 'cloud columns' }); run.setPipeline(this.pipe); run.setBindGroup(0, bind); run.dispatchWorkgroups(TILE / 8, TILE / 8); run.end(); enc.copyBufferToBuffer(out, 0, back, 0, size); d.queue.submit([enc.finish()]);
    try { await back.mapAsync(GPUMapMode.READ); return new Float32Array(back.getMappedRange().slice(0)); } finally { for (const b of own) b.destroy(); }
  }
}
/** Light a column sends back, by its whole depth: what match.mjs of the old branch compares, with its bounds (mean .004, 3 texels in a hundred by over .02). */
export function apart(want: Float32Array, got: Float32Array): { mean: number; far: number; worst: number } {
  const light = (a: Float32Array, o: number) => { let t = 0; for (const l of [0, 3, 12, 6]) t += a[o + l + 2]! * (a[o + l + 1]! - a[o + l]!); return t / (t + 7.7); }, n = want.length / COLUMN; let sum = 0, far = 0, worst = 0;
  for (let i = 0; i < n; i++) { const e = Math.abs(light(want, i * COLUMN) - light(got, i * COLUMN)); sum += e; if (!(e <= 0.02)) far++; worst = Math.max(worst, e); }
  return { mean: sum / n, far: far / n, worst };
}
