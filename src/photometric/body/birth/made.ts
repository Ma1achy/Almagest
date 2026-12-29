/**
 * The tables of one young disc on the graphics card, made off the page: its dust on a grid about the star (a quick one first, then that of the kept pictures of cloud/planet-discs-3) and,
 * for each set of bands, light scattered many times. What stood before stays until the next is whole.
 */
import { workerCrew } from '../../../engine/crew';
import type { Crew } from '../../../engine/jobs';
import { retire } from '../../gpu/retired';
import { coarseNumbers, readFlow, sceneNumbers, SEED, THREADS } from './core';
import { toHalf } from './jet';
import { BIRTH_JOBS, type RowAsk } from './jobs';
import { optics } from './optics';
import { wedgeBytes, wedgesIn, type Wedge, type WedgePlace } from './wedge';
import { at, cellsOf, type Birth, type Cells, type Flow } from './record';

/** Packets of light in all: those of the kept pictures, and of the quick grid. */
export const PACKETS = { whole: 3e6, first: 8e5 } as const;
/** Radii and rows of latitude that can hold dust; the rest is empty and is not kept. */
export interface Kept { radii: number; from: number; rows: number }
const U = (lat: number) => { const y = Math.abs(lat) / (Math.PI / 2), p = .42 / .58, q = y / .58, a = Math.cbrt(q / 2 + Math.sqrt(q * q / 4 + p * p * p / 27)); return Math.sign(lat) * (a - p / (3 * a)); };
export function keptOf(b: Birth, c: Cells): Kept {
  const [nr, nt] = c.shape, dl = Math.log(b.rmax / b.r0) / nr, far = 5 * at(b, 'rd');
  if (b.second || at(b, 'env') + at(b, 'cloud') > 0 || b.streams.length || at(b, 'rbreak') > 0 || at(b, 'warp') !== 0) return { radii: nr, from: 0, rows: nt };
  // No dust past 6.6 heights of the gas (disc_at).
  const flat = (R: number) => Math.atan(6.6 * at(b, 'h100') / 100 * (R / 100) ** at(b, 'flare')), u = U(Math.max(flat(far), flat(at(b, 'rin')))), from = Math.max(0, Math.floor((1 - u) / 2 * nt - .5) - 2);
  return { radii: Math.min(nr, Math.ceil(Math.log(far / b.r0) / dl) + 2), from, rows: nt - 2 * from };
}
export interface Dust { which: 'whole' | 'first'; cells: Cells; kept: Kept; grid: GPUTexture; copy: Float64Array<ArrayBuffer> }
export interface Light { key: string; of: Dust; a: GPUTexture; b: GPUTexture; cells: [number, number, number] }
export class BirthTables {
  flow: Flow | null = null; dust: Dust | null = null; light: Light | null = null; sand: GPUTexture | null = null;
  /** The finer piece about an eye that stands close by. */
  wedge: { key: string; of: Wedge; grid: GPUTexture } | null = null; fining = false;
  /** Nothing more is to come for the bands asked last. */
  done = false; failed = false;
  private crew: Crew | null = null; private gone = false; private wants = ''; private um: readonly number[] = []; private coming: Promise<void> | null = null;
  /** `make`: the crew; a test hands in its own. */
  constructor(private readonly device: GPUDevice, readonly birth: Birth, private readonly ready: () => void, private readonly make: () => Crew = () => workerCrew(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })), private readonly read: (name: string) => Promise<ArrayBuffer> = name => fetch(new URL(`./flow/${name}.flow`, import.meta.url)).then(r => { if (!r.ok) throw new Error(`The flow "${name}" did not come: ${r.status}`); return r.arrayBuffer(); })) {}
  /** Asks for everything a picture in these bands (um, one for each channel) needs. Cold sand alone needs no grid. */
  ask(um: readonly number[], sandOnly: boolean): void {
    const key = `${sandOnly} ${um.join()}`;
    if (key === this.wants || this.failed) return;
    this.wants = key; this.um = um; this.done = false;
    this.coming = (this.coming ?? Promise.resolve()).then(() => this.wants === key && !this.gone ? this.run(key, sandOnly) : undefined).catch((e: unknown) => { if (!this.gone) { this.failed = true; console.error('A disc in which planets form cannot be made.', e); this.ready(); } });
  }
  private async run(key: string, sandOnly: boolean): Promise<void> {
    if (this.birth.flow && !this.flow) this.flow = readFlow(await this.read(this.birth.flow));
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
    // Nobody waits for the workers now: they hold a whole system each.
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
    // Too large for this card: the quick grid stands.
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
  private place = '';
  /** Asks for a fine piece there; null: none is needed; undefined: the eye moves, what stands may stand. It is begun when all else is made. */
  near(w: WedgePlace | null | undefined, free = 0): void {
    if (w === undefined || w && (!this.done || this.failed)) return; const place = w ? JSON.stringify(w) : ''; if (place === this.place) return; this.place = place;
    if (!w) { retire(this.device, this.wedge?.grid); this.wedge = null; this.fining = false; return; }
    this.fining = true; void this.fine(w, place, free + this.wedgeHolds()).catch((e: unknown) => { if (!this.gone) console.error('The fine piece of a young disc cannot be made.', e); }).finally(() => { if (this.place === place && !this.gone) { this.fining = false; this.ready(); } });
  }
  /** The one that stands goes when the next is there. */
  private wedgeHolds() { return this.wedge ? wedgeBytes(this.wedge.of.shape) : 0; }
  private async fine(at: WedgePlace, place: string, free: number): Promise<void> {
    const crew = this.make(), d = this.device, off = () => this.gone || this.place !== place;
    try {
      crew.know?.('system', String(this.told++), sceneNumbers(this.birth, cellsOf(this.birth, this.dust?.which ?? 'first'), this.flow));
      for (const size of wedgesIn(free)) {
        const w: Wedge = { ...at, ...size }, [nr, nt, nf] = w.shape, which = w.shape.join(' x '); if (off()) return;
        d.pushErrorScope('out-of-memory'); const grid = this.texture(`birth wedge, ${which}`, 'rgba16float', [nf, nt, nr]), short = await d.popErrorScope(); if (short) { grid.destroy(); return; }
        await Promise.all(Array.from({ length: nt }, async (_, j) => { if (off()) return; const { cells } = await crew.run('birth', 'wedge', { wedge: w, j }, BIRTH_JOBS.jobs!.wedge!.estimateMs) as { cells: Uint16Array<ArrayBuffer> }; if (!off()) d.queue.writeTexture({ texture: grid, origin: [0, j, 0] }, cells, { bytesPerRow: 8 * nf, rowsPerImage: 1 }, [nf, 1, nr]); }));
        if (off()) { grid.destroy(); return; } retire(d, this.wedge?.grid); this.wedge = { key: `${place} ${which}`, of: w, grid }; this.ready();
      }
    } finally { crew.stop(); }
  }
  destroy(): void { this.gone = true; retire(this.device, this.wedge?.grid); this.crew?.stop(); retire(this.device, this.dust?.grid, this.light?.a, this.light?.b, this.sand); }
}
