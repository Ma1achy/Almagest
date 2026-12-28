import { noteFault } from '../../../core/workers/spawn';
import { fetchBytes } from '../../../core/loading/held-file';
// source: cloud/planet-discs-3
import { workerCrew } from '../../../engine/run/jobs/crew';
import type { Crew } from '../../../engine/run/jobs/queue';
import { retire } from '../../../engine/render/gpu/memory/retired.gpu';
import { coarseNumbers, readFlow, sceneNumbers, SEED, THREADS } from './core';
import { toHalf } from './belts/jet';
import { BIRTH_JOBS, type RowAsk } from './jobs';
import { optics } from './optics';
import { cellsOf, type Birth, type Cells, type Flow } from '../../../makers/cosmos/discs/planet-forming-disc';
import { PACKETS, type Kept, keptOf } from './belts/packets';

export interface Dust { which: 'whole' | 'first'; cells: Cells; kept: Kept; grid: GPUTexture; copy: Float64Array<ArrayBuffer> }
export interface Light { key: string; of: Dust; a: GPUTexture; b: GPUTexture; cells: [number, number, number] }
export class BirthTables {
  flow: Flow | null = null; dust: Dust | null = null; light: Light | null = null; sand: GPUTexture | null = null;
  done = false; failed = false;
  private crew: Crew | null = null; private gone = false; private wants = ''; private um: readonly number[] = []; private coming: Promise<void> | null = null;
  constructor(private readonly device: GPUDevice, readonly birth: Birth, private readonly ready: () => void, private readonly make: () => Crew = () => workerCrew(() => new Worker(new URL('./jobs/birth.worker.ts', import.meta.url), { type: 'module' })), private readonly read = (name: string) => fetchBytes(name, new URL(`./flow/${name}.flow`, import.meta.url))) {}
  private refuse(why: unknown) {
    if (this.gone) return;
    this.failed = true;
    noteFault('A disc in which planets form cannot be made.', String(why));
    this.ready();
  }
  ask(um: readonly number[], sandOnly: boolean): void {
    const key = `${sandOnly} ${um.join()}`;
    if (key === this.wants || this.failed) return;
    this.wants = key; this.um = um; this.done = false;
    this.coming = (this.coming ?? Promise.resolve()).then(() => this.wants === key && !this.gone ? this.run(key, sandOnly) : undefined).catch((e: unknown) => this.refuse(e));
  }
  private async run(key: string, sandOnly: boolean): Promise<void> {
    if (this.birth.flow && !this.flow) {
      const data = await this.read(this.birth.flow);
      if (!data.ok) return this.refuse(data.error.message);
      this.flow = readFlow(data.value);
    }
    if (this.gone) return;
    this.crew ??= this.make();
    if (!this.sand) await this.maps();
    if (!sandOnly) for (const which of ['first', 'whole'] as const) {
      if (this.gone || this.wants !== key) return;
      if (this.dust?.which === 'whole' && which === 'first') continue;
      const dust = this.dust?.which === which ? this.dust : await this.grid(which), light = dust && await this.lit(dust, key);
      if (this.gone || !light) return;
      if (this.dust !== dust) { retire(this.device, this.dust?.grid); this.dust = dust; }
      retire(this.device, this.light?.a, this.light?.b); this.light = light; this.ready();
    }
    if (this.wants !== key) return;
    this.crew?.stop(); this.crew = null; this.done = true; this.ready();
  }
  private texture(label: string, format: GPUTextureFormat, [x, y, z]: readonly [number, number, number]): GPUTexture { return this.device.createTexture({ label, format, dimension: '3d', size: [x, y, z], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT }); }
  private async maps(): Promise<void> {
    this.tellSystem(cellsOf(this.birth, 'first'));
    const { rows, map } = await this.crew!.run('birth', 'sand', {}, BIRTH_JOBS.jobs!.sand!.estimateMs) as { rows: number; map: Float32Array<ArrayBuffer> }, wide = map.length / rows;
    if (this.gone) return;
    this.sand = this.device.createTexture({ label: 'birth sand', format: 'r32float', size: [wide, rows], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.device.queue.writeTexture({ texture: this.sand }, map, { bytesPerRow: 4 * wide }, [wide, rows]);
  }
  private told = 0;
  private tellSystem(c: Cells) { this.crew!.know?.('system', String(this.told++), sceneNumbers(this.birth, c, this.flow)); }
  private async grid(which: 'whole' | 'first'): Promise<Dust | null> {
    const c = cellsOf(this.birth, which), [, nt, nf] = c.shape, kept = keptOf(this.birth, c), d = this.device, est = BIRTH_JOBS.jobs!.row!.estimateMs;
    d.pushErrorScope('out-of-memory'); const grid = this.texture(`birth dust, ${which}`, 'rgba16float', [nf, kept.rows, kept.radii]), short = await d.popErrorScope();
    if (short && which === 'whole') { grid.destroy(); return null; }
    this.tellSystem(c);
    const sums = await Promise.all(Array.from({ length: nt }, async (_, j) => {
      const r = await this.crew!.run('birth', 'row', { j, kept: kept.radii, by: c.by, wide: nf } satisfies RowAsk, est) as { cells: Uint16Array<ArrayBuffer>; sums: Float64Array };
      if (!this.gone && j >= kept.from && j < kept.from + kept.rows) d.queue.writeTexture({ texture: grid, origin: [0, j - kept.from, 0] }, r.cells, { bytesPerRow: 8 * nf, rowsPerImage: 1 }, [nf, 1, kept.radii]);
      return r.sums;
    }));
    if (this.gone) { grid.destroy(); return null; }
    return { which, cells: c, kept, grid, copy: coarseNumbers(this.birth, c, sums) };
  }
  private async lit(dust: Dust, key: string): Promise<Light | null> {
    const packets = PACKETS[dust.which], { shape, by } = dust.cells, cells = shape.map((n, i) => Math.floor(n / by[i]!)) as [number, number, number], n = 4 * cells[0] * cells[1] * cells[2], all = new Float64Array(3 * n), jobs = BIRTH_JOBS.jobs!;
    this.crew!.know?.('copy', String(this.told++), dust.copy);
    await Promise.all(this.um.flatMap((um, b) => Array.from({ length: THREADS }, async (_, t) => {
      const r = await this.crew!.run('birth', 'fly', { optics: optics(um).flat(), packets: Math.floor(packets / THREADS), seed: SEED + t }, jobs.fly!.estimateMs) as { flown: Float64Array };
      for (let i = 0; i < n; i++) all[b * n + i]! += r.flown[i]!;
    })));
    if (this.gone) return null;
    const { table } = await this.crew!.run('birth', 'finish', { flown: all, packets, second: !!this.birth.second }, jobs.finish!.estimateMs) as { table: Float32Array };
    if (this.gone) return null;
    const a = new Uint16Array(n), b = new Uint16Array(n), size = [cells[2], cells[1], cells[0]] as const;
    for (let i = 0; 4 * i < n; i++) for (let k = 0; k < 6; k++) (k < 4 ? a : b)[4 * i + (k & 3)] = toHalf(table[6 * i + k]!);
    const [ta, tb] = [a, b].map((v, i) => { const t = this.texture(`birth light ${i}`, 'rgba16float', size); this.device.queue.writeTexture({ texture: t }, v, { bytesPerRow: 8 * size[0], rowsPerImage: size[1] }, size); return t; }) as [GPUTexture, GPUTexture];
    return { key, of: dust, a: ta, b: tb, cells };
  }
  destroy(): void { this.gone = true; this.crew?.stop(); retire(this.device, this.dust?.grid, this.light?.a, this.light?.b, this.sand); }
}
