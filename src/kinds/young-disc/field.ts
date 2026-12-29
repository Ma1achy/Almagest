/**
 * Discs under gas that still falls in, as cloud/discs-systems drew them with its third renderer: one generated system at .1 and 1 million years (sheets.py `ages`, key 79), and a star being born, a little
 * older, and in an outburst (`cradle`). Their numbers (field.py) are in field.json, made by tools/birth/reference-field.py. The tables of transfer.py `Scene` are made off the page: cells, warmth of the dust,
 * columns from the star, light scattered many times; the march is kinds/young-disc/shaders/field.wgsl. Lengths in au. Light in the old unit (optics.ts).
 */
import { Table } from '../../engine/table';
import { workerCrew } from '../../engine/crew';
import type { Crew } from '../../engine/jobs';
import fieldWgsl from './shaders/field.wgsl?raw';
import layerWgsl from './shaders/layer.wgsl?raw';
import noiseWgsl from './shaders/noise.wgsl?raw';
import { retire } from '../../engine/gpu/retired';
import { resolveWgslModule } from '../../engine/gpu/wgsl-modules';
import type { V3 } from '../../core/sunlight';
import type { Room } from './core';
import OLD from './field.json';
import { toHalf } from './jet';
import { BIRTH_JOBS } from './jobs';
import { sizes, small, starSpec } from './optics';

export type FieldKind = keyof typeof OLD;
export interface FieldDisc { p: readonly number[]; gaps: readonly (readonly number[])[]; lum: number; teff: number }
export const FIELDS = OLD as Readonly<Record<FieldKind, FieldDisc>>;
export const isField = (x: unknown): x is FieldKind => typeof x === 'string' && Object.hasOwn(FIELDS, x);
/** Places in `p`, the order of field.py. */
const [SIG_S, SIG_L, RC, GAM, RIN, CAV, CAVD, H100, FLARE, HL, RMM, , , , , RENV, RHOENV, CC, CAVK, NOISE, ROUT, SEED, , SHARP] = Array.from({ length: 24 }, (_, i) => i) as number[] & { length: 24 };
export const fieldReach = (f: FieldDisc): number => f.p[ROUT!]!;
/** What the core is told of one. */
export const fieldNumbers = (f: FieldDisc): Float64Array<ArrayBuffer> => { const a = new Float64Array(41 + 4 * f.gaps.length); a.set(f.p); a[40] = f.gaps.length; f.gaps.forEach((g, i) => a.set(g, 41 + 4 * i)); return a; };

/** Tables of the old pictures. `whole` round: the cradle has cells round the star, the two ages have rings alone. `fine`: length of a step. */
export interface Plan { heat: Room; many: Room; samples: number; columns: { n: number; m: number; nf: number; seg: number }; packets: number; warm: number; fine: number }
export function planOf(kind: FieldKind): Plan {
  const round = !kind.startsWith('age-');
  return { heat: [110, 72, 1], many: round ? [110, 80, 48] : [180, 120, 1], samples: round ? 3 : 5, columns: round ? { n: 240, m: 160, nf: 128, seg: 2 } : { n: 330, m: 288, nf: 1, seg: 3 }, packets: kind === 'class-0' ? 2.4e6 : 9e5, warm: round ? 4e4 : 8e4, fine: round ? .35 : .25 };
}
/** Grains to a millimetre: small ones as the renderer has them, and the rest. */
export const fieldOptics = (um: number): number[] => [...small(um), ...sizes(um, 1000)];
const WAVES = 46, ROUNDS = 4, THREADS = 4, FLOOR = 8, HEAT_SEED = 5, SEED_MANY = 11;
/** Wavelengths, optics and star for the warmth of the dust. */
export function heatNumbers(f: FieldDisc): Float64Array<ArrayBuffer> { const um = Array.from({ length: WAVES }, (_, i) => .12 * (3000 / .12) ** (i / (WAVES - 1))); return Float64Array.from([...um, ...um.flatMap(fieldOptics), f.lum, f.teff]); }

interface Tables { columns: GPUTexture; many: GPUTexture[]; key: string }
export class FieldTables {
  heat: GPUTexture | null = null; light: Tables | null = null; done = false; failed = false;
  private crew: Crew | null = null; private gone = false; private wants = ''; private told = 0; private coming: Promise<void> | null = null; private columns: GPUTexture | null = null; private cells: Float64Array | null = null;
  private readonly plan: Plan; private readonly numbers: Float64Array; readonly disc: FieldDisc;
  constructor(private readonly device: GPUDevice, readonly kind: FieldKind, private readonly ready: () => void, private readonly make: () => Crew = () => workerCrew(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })), /** Of a test: smaller tables. */ plan?: Plan) { this.disc = FIELDS[kind]; this.plan = plan ?? planOf(kind); this.numbers = fieldNumbers(this.disc); }
  /** All a picture in these bands (um) needs. Cold sand glows alone: it needs no starlight. */
  ask(um: readonly number[], sandOnly: boolean): void {
    const key = sandOnly ? 'sand' : um.join(); if (key === this.wants || this.failed) return; this.wants = key; this.done = false;
    this.coming = (this.coming ?? Promise.resolve()).then(() => this.wants === key && !this.gone ? this.run(key, um, sandOnly) : undefined).catch((e: unknown) => { if (!this.gone) { this.failed = true; console.error('A disc under falling gas cannot be made.', e); this.ready(); } });
  }
  private job<T>(name: string, data: unknown): Promise<T> { return this.crew!.run('birth', name, data, BIRTH_JOBS.jobs![name]!.estimateMs) as Promise<T>; }
  private tell(topic: string, value: Float64Array): void { this.crew!.know?.(topic, String(this.told++), value); }
  private texture(label: string, format: GPUTextureFormat, size: readonly [number, number, number], data: Uint16Array<ArrayBuffer> | Float32Array<ArrayBuffer>, bytes: number): GPUTexture {
    const t = this.device.createTexture({ label, format, dimension: '3d', size: [...size], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); this.device.queue.writeTexture({ texture: t }, data, { bytesPerRow: bytes * size[0], rowsPerImage: size[1] }, [...size]); return t;
  }
  private async fill(room: Room, ns: number): Promise<Float64Array> {
    const n = 2 * room[1] * room[2], all = new Float64Array(room[0] * n); await Promise.all(Array.from({ length: room[0] }, async (_, i) => { all.set((await this.job<{ rho: Float64Array }>('cells', { room, ns, i })).rho, i * n); })); return all;
  }
  /** Four chains of packets, their sums added up. */
  private async fly(name: string, data: object, packets: number, seed: number): Promise<Float64Array> { const all = await Promise.all(Array.from({ length: THREADS }, (_, q) => this.job<{ flown: Float64Array }>(name, { ...data, packets: Math.floor(packets / THREADS), seed: seed + q }))), sum = all[0]!.flown; for (const { flown } of all.slice(1)) for (let i = 0; i < sum.length; i++) sum[i]! += flown[i]!; return sum; }
  private async run(key: string, um: readonly number[], sandOnly: boolean): Promise<void> {
    const { plan, disc } = this; this.crew ??= this.make(); this.tell('field', this.numbers);
    if (!this.heat) {
      const room = plan.heat; this.tell('cells', await this.fill(room, 6)); this.tell('star', heatNumbers(disc)); let t: Float64Array | null = null;
      for (let k = 0; k < ROUNDS; k++) { if (this.gone) return; const packets = plan.warm * (k === ROUNDS - 1 ? 4 : 1), flown = await this.fly('warm', { room, t }, packets, HEAT_SEED + 100 * k); t = (await this.job<{ t: Float64Array }>('warmed', { room, flown, packets, least: FLOOR })).t; }
      const { t: soft } = await this.job<{ t: Float32Array }>('soft', { room, t }); if (this.gone) return;
      this.heat = this.texture('birth warmth', 'r16float', [1, room[1], room[0]], Uint16Array.from(soft, toHalf), 2); this.ready();
    }
    if (!sandOnly) {
      const { n, m, nf, seg } = plan.columns, wide = n + 59;
      if (!this.columns) {
        const all = new Uint16Array(2 * nf * (m + 1) * wide);
        await Promise.all(Array.from({ length: m + 1 }, async (_, j) => { const { ln } = await this.job<{ ln: Float32Array }>('columns', { n, m, nf, seg, j }); for (let i = 0; i < wide; i++) for (let k = 0; k < 2 * nf; k++) all[(i * (m + 1) + j) * 2 * nf + k] = toHalf(ln[i * 2 * nf + k]!); }));
        if (this.gone) return; this.columns = this.texture('birth columns', 'rg16float', [nf, m + 1, wide], all, 4);
      }
      this.cells ??= await this.fill(plan.many, plan.samples); if (this.gone || this.wants !== key) return; this.tell('cells', this.cells);
      const room = plan.many, many: GPUTexture[] = [];
      for (const [b, l] of um.entries()) { const flown = await this.fly('scatter', { room, optics: fieldOptics(l) }, plan.packets, SEED_MANY + b), { table } = await this.job<{ table: Float32Array }>('lit', { room, flown, packets: plan.packets }); if (this.gone || this.wants !== key) { retire(this.device, ...many); return; } many.push(this.texture(`birth light, band ${b}`, 'rgba16float', [room[2], room[1], room[0]], Uint16Array.from(table, toHalf), 8)); }
      retire(this.device, ...this.light?.many ?? []); this.light = { columns: this.columns, many, key };
    }
    this.crew.stop(); this.crew = null; this.done = true; this.ready();
  }
  destroy(): void { this.gone = true; this.crew?.stop(); retire(this.device, this.heat, this.columns, ...this.light?.many ?? []); }
}

/** Struct Field of kinds/young-disc/shaders/field.wgsl. */
export const FieldRows = new Table('FIELD', { near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'], star: ['r', 'g', 'b', 'reach'], warm: ['r', 'g', 'b', 'inner'], unit: ['r', 'g', 'b', 'step'],
  wide: ['small', 'large', 'radius', 'power'], tall: ['height', 'power', 'large', 'edge'], hole: ['radius', 'left', 'sharp', 'rough'], fall: ['far', 'dense', 'lands', 'open'], optics: 6, gaps: 12, columns: ['n', 'm', 'nf', 'own'], many: ['n', 'm', 'nf', 'own'], heat: ['n', 'm', 'nf', 'own'], turn: ['done:u32', 'first:u32', 'gaps:u32', 'sand:u32'], seed: ['seed', 'high'] } as const);
export const fieldCode = () => resolveWgslModule('kinds/young-disc/shaders/field.wgsl', { 'kinds/young-disc/shaders/field.wgsl': fieldWgsl, 'kinds/young-disc/shaders/noise.wgsl': noiseWgsl, 'kinds/young-disc/shaders/layer.wgsl': layerWgsl });
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! }), AUCM = 1.495978707e13;
export function fieldRows(kind: FieldKind, um: readonly number[], sand: boolean, e: { near: V3; away: number; right: V3; up: V3; fwd: V3; pixel: number; width: number; height: number }, plan = planOf(kind)): { data: Float32Array<ArrayBuffer>; unit: number[] } {
  const f = FIELDS[kind], P = (i: number | undefined) => f.p[i!]!, star = starSpec({ ...f, rim: 0 }, um).map(x => 4 * Math.PI * x), warm = um.map(u => 14387.769 / u / 5772), o = um.map(fieldOptics), glow = (T: number, c: number) => Math.expm1(warm[c]!) / Math.expm1(Math.min(700, warm[c]! * 5772 / T));
  // The unit: a power of two under the brightest it can hold, starlight on dust at the inner edge or the hottest dust.
  const unit = um.map((_, c) => 2 ** (Math.ceil(Math.log2(Math.max(sand ? 0 : star[c]! / P(RIN) ** 2, glow(2000, c)))) - 14)), room = ([n, m, nf]: Room, own: number) => ({ n, m, nf, own });
  return { unit, data: FieldRows.patch({ near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height }, star: { ...rgb(star), reach: P(ROUT) }, warm: { ...rgb(warm), inner: P(RIN) }, unit: { ...rgb(unit), step: sand ? .25 : plan.fine },
    wide: { small: P(SIG_S), large: P(SIG_L), radius: P(RC), power: P(GAM) }, tall: { height: P(H100), power: P(FLARE), large: P(HL), edge: P(RMM) }, hole: { radius: P(CAV), left: P(CAVD), sharp: P(SHARP), rough: P(NOISE) }, fall: { far: P(RENV), dense: P(RHOENV) * AUCM, lands: P(CC), open: P(CAVK) },
    optics: [0, 3].flatMap(k => o.flatMap(q => [q[k]!, q[k + 1]!, q[k + 2]!, 0])), gaps: [...f.gaps.flat(), ...Array<number>(48).fill(0)].slice(0, 48), columns: room([plan.columns.n, plan.columns.m, plan.columns.nf], .7), many: room(plan.many, .35), heat: room(plan.heat, .35),
    turn: { done: 0, first: 0, gaps: f.gaps.length, sand: Number(sand) }, seed: { seed: P(SEED), high: P(H100) * (P(RC) * .3 / 100) ** P(FLARE) / (P(RC) * .3) } }).data as Float32Array<ArrayBuffer> };
}
