import { logMessage } from '../../core/messages';
import { computePipeline } from './pipelines';
import { SUBMIT_BUDGET_MS } from './submit-budget';
import shaftsSrc from '../volume/shaders/dust-shafts.wgsl?raw';

/** Directions across a region's map without its border, radii of it, and samples between two radii (dust-shafts.wgsl). */
export const SHAFT_SIDE = 64, SHAFT_RADII = 24, SHAFT_FINE = 2;
export const SHAFT_MOST = 32;
/** Cells of the regions' light with shadows in it: a shaft is narrower than what the light alone needs (dust-volume.ts regionCells). */
export const SHAFT_CELLS = { cells: 96, slices: 192 } as const;
const PLAIN = 'wall + kappa * max(r - lit, 0.0)';
const PIECES = 64;

/** The march's text with region_froxel's light dimmed by the dust it passed. */
export function shaftText(march: string): string {
  const parts = march.split(PLAIN);
  if (parts.length !== 2) throw Error('dust shafts: hii_shine no longer has the dust depth they replace');
  return `${parts.join('wall + sh_depth(row, pos / r, r, lit, reach, kappa * max(r - lit, 0.0))')}\n${shaftsSrc}`;
}

export interface ShaftSource { /** The region itself. */ of: object; seat: number; score: number }
/**
 * The brightest `most` and how much each one's shadows count: nothing at the score of the first left out, all from 1.5 times that,
 * so that none comes or goes at once.
 */
export function chooseSources(all: readonly ShaftSource[], most: number): (ShaftSource & { share: number })[] {
  const by = [...all].sort((a, b) => b.score - a.score), cut = by[most]?.score ?? 0;
  return by.slice(0, most).flatMap(s => {
    const t = cut > 0 ? Math.min(1, 2 * (s.score / cut - 1)) : 1, share = t * t * (3 - 2 * t);
    return share > 0 ? [{ ...s, share }] : [];
  });
}

interface Slot { of: object | null; rows: number }

/** Shadows of the dust in the light of the brightest regions: their maps, and the pass that lights the dust with them. */
export class DustShafts {
  private pipes: { depths: GPUComputePipeline; light: GPUComputePipeline } | null = null;
  private failed = false;
  private readonly slots: Slot[];
  private readonly map: GPUTexture;
  private readonly seats: GPUBuffer;
  private readonly jobs: GPUBuffer;
  private readonly fillGroup: GPUBindGroup;
  private readonly readGroup: GPUBindGroup;
  private readonly fillLayout: GPUBindGroupLayout;
  private readonly readLayout: GPUBindGroupLayout;
  private seatKey = '';
  private sceneKey = '';
  private changes = 0;
  /** Another frame goes on with it. */
  pending = true;

  constructor(private readonly device: GPUDevice, march: string, region: GPUBindGroupLayout, vt: GPUBindGroupLayout, readonly count: number, onReady: () => void) {
    const C = GPUShaderStage.COMPUTE, side = SHAFT_SIDE + 2;
    this.slots = Array.from({ length: count }, () => ({ of: null, rows: 0 }));
    this.map = device.createTexture({ label: 'dust shafts', dimension: '3d', format: 'rgba16float', size: [side, side, count * SHAFT_RADII],
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    const uniform = (label: string, size: number) => device.createBuffer({ label, size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.seats = uniform('dust shaft seats', 16384);
    this.jobs = uniform('dust shaft pieces', 256 * PIECES);
    this.fillLayout = device.createBindGroupLayout({ label: 'dust shaft depths', entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 16 } },
      { binding: 1, visibility: C, storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }] });
    this.readLayout = device.createBindGroupLayout({ label: 'dust shafts', entries: [
      { binding: 2, visibility: C, buffer: { type: 'uniform' } }, { binding: 3, visibility: C, texture: { sampleType: 'float', viewDimension: '3d' } }] });
    this.fillGroup = device.createBindGroup({ layout: this.fillLayout, entries: [{ binding: 0, resource: { buffer: this.jobs, size: 16 } }, { binding: 1, resource: this.map.createView() }] });
    this.readGroup = device.createBindGroup({ layout: this.readLayout, entries: [{ binding: 2, resource: { buffer: this.seats } }, { binding: 3, resource: this.map.createView() }] });
    const module = device.createShaderModule({ code: shaftText(march), label: 'dust shafts' });
    const none = device.createBindGroupLayout({ label: 'none', entries: [] });
    this.none = device.createBindGroup({ layout: none, entries: [] });
    const make = (entryPoint: string, bindGroupLayouts: GPUBindGroupLayout[]) => computePipeline(device, `dust shafts ${entryPoint}`,
      { label: entryPoint, layout: device.createPipelineLayout({ bindGroupLayouts }), compute: { module, entryPoint } });
    Promise.all([make('shaft_depths', [none, vt, this.fillLayout]), make('region_froxel', [region, vt, this.readLayout])])
      .then(([depths, light]) => { this.pipes = { depths, light }; onReady(); },
        (e: unknown) => { this.failed = true; this.pending = false; onReady(); console.error('The shafts in the dust did not compile.', e); logMessage('The shafts in the dust did not compile.', 'error'); });
  }
  private readonly none: GPUBindGroup;

  /** Changes with what the light on the dust would be. */
  get key(): string { return `shafts ${this.changes}`; }

  /** Make the maps that are missing, as far as one frame allows (`whole`: all). In submits of their own, before the frame's. */
  encode(scene: string, sources: readonly ShaftSource[], vt: GPUBindGroup, msPerRay: number, whole: boolean): void {
    if (!this.pipes) { this.pending = !this.failed; return; }
    if (scene !== this.sceneKey) { this.sceneKey = scene; for (const s of this.slots) { s.of = null; s.rows = 0; } }
    const chosen = chooseSources(sources, this.count), wanted = new Set(chosen.map(s => s.of)), side = SHAFT_SIDE + 2;
    const held = new Map(this.slots.flatMap(s => s.of ? [[s.of, s] as const] : [])), free = this.slots.filter(s => !s.of || !wanted.has(s.of));
    for (const c of chosen) if (!held.has(c.of)) { const s = free.pop()!; s.of = c.of; s.rows = 0; held.set(c.of, s); }
    const Q = this.device.queue, rowsAPiece = 8 * Math.max(1, Math.floor(SUBMIT_BUDGET_MS / 2 / Math.max(1e-9, msPerRay * side) / 8));
    // One frame does one piece's worth of rows; a capture does all of them, still in pieces.
    let left = rowsAPiece;
    const run = () => {
      const enc = this.device.createCommandEncoder({ label: 'dust shafts' }), p = enc.beginComputePass({ label: 'dust shaft depths' });
      p.setPipeline(this.pipes!.depths); p.setBindGroup(0, this.none); p.setBindGroup(1, vt);
      let n = 0;
      for (const c of chosen) {
        const s = held.get(c.of)!;
        if (s.rows >= side || left <= 0 || n >= PIECES) continue;
        const rows = Math.min(8 * Math.ceil(left / 8), side - s.rows);
        Q.writeBuffer(this.jobs, 256 * n, Uint32Array.of(s.rows, this.slots.indexOf(s), c.seat, rows));
        p.setBindGroup(2, this.fillGroup, [256 * n++]);
        p.dispatchWorkgroups(Math.ceil(side / 8), Math.ceil(rows / 8));
        s.rows += rows; left -= rows;
      }
      p.end();
      if (n) Q.submit([enc.finish()]);
      return n > 0;
    };
    while (run() && whole) left = rowsAPiece;
    this.pending = chosen.some(c => held.get(c.of)!.rows < side);
    const seats = new Float32Array(4096);
    for (const c of chosen) { const s = held.get(c.of)!; if (s.rows >= side) seats[c.seat] = 2 * this.slots.indexOf(s) + Math.fround(c.share); }
    const key = `${scene}|${chosen.map(c => `${c.seat}:${seats[c.seat]}`).join()}`;
    if (key !== this.seatKey) { this.seatKey = key; this.changes++; Q.writeBuffer(this.seats, 0, seats); }
  }

  /** The pass over the cells of the regions' light, with groups 0 and 1 of the plain one. False: not there yet. */
  begin(p: GPUComputePassEncoder): boolean {
    if (!this.pipes) return false;
    p.setPipeline(this.pipes.light);
    p.setBindGroup(2, this.readGroup);
    return true;
  }
  /** Depths by radius over all directions of each source that is ready: mean, least and most (for tests and tools). */
  async depths(): Promise<{ mean: number[]; least: number[]; most: number[] }[]> {
    const side = SHAFT_SIDE + 2, row = 256 * Math.ceil(8 * side / 256), layers = this.count * SHAFT_RADII, dev = this.device;
    const b = dev.createBuffer({ label: 'shafts, read', size: row * side * layers, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: this.map }, { buffer: b, bytesPerRow: row, rowsPerImage: side }, [side, side, layers]);
    dev.queue.submit([enc.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const h = new Uint16Array(b.getMappedRange()), of = (v: number) => (v >> 10 & 31 ? 2 ** ((v >> 10 & 31) - 15) * (1 + (v & 1023) / 1024) : (v & 1023) / 2 ** 24);
    const out = this.slots.flatMap((s, k) => s.of && s.rows >= side ? [Array.from({ length: SHAFT_RADII }, (_, r) => {
      const all: number[] = [];
      for (let y = 1; y <= SHAFT_SIDE; y++) for (let x = 1; x <= SHAFT_SIDE; x++) all.push(of(h[((k * SHAFT_RADII + r) * side + y) * row / 2 + 4 * x]!));
      return [all.reduce((a, c) => a + c, 0) / all.length, Math.min(...all), Math.max(...all)];
    })] : []).map(r => ({ mean: r.map(x => x[0]!), least: r.map(x => x[1]!), most: r.map(x => x[2]!) }));
    b.destroy();
    return out;
  }
  destroy(): void { this.map.destroy(); this.seats.destroy(); this.jobs.destroy(); }
}
