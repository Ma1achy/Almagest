// source: cloud/discs-systems field.py, transfer.py, sheets.py; au
import { workerCrew } from '../../../../engine/run/jobs/crew';
import type { Crew } from '../../../../engine/run/jobs/queue';
import { retire } from '../../../../engine/render/gpu/memory/retired.gpu';
import type { Room } from '../core';
import { toHalf } from './jet';
import { BIRTH_JOBS } from '../jobs/index';
import type { FieldKind, FieldDisc } from '../../../../universe/systems/discs/field';
import { fieldNumbers, fieldRecord, type Plan, planOf, fieldOptics, heatNumbers } from './rows';

const ROUNDS = 4, THREADS = 4, FLOOR = 8, HEAT_SEED = 5, SEED_MANY = 11;

interface Tables { columns: GPUTexture; many: GPUTexture[]; key: string }
export class FieldTables {
  heat: GPUTexture | null = null; light: Tables | null = null; done = false; failed = false;
  private crew: Crew | null = null; private gone = false; private wants = ''; private told = 0; private coming: Promise<void> | null = null; private columns: GPUTexture | null = null; private cells: Float64Array | null = null;
  private readonly plan: Plan; private readonly numbers: Float64Array; readonly disc: FieldDisc;
  constructor(private readonly device: GPUDevice, source: FieldKind | FieldDisc, private readonly ready: () => void, private readonly make: () => Crew = () => workerCrew(() => new Worker(new URL('../jobs/birth.worker.ts', import.meta.url), { type: 'module' })), plan?: Plan) {
    this.disc = fieldRecord(source);
    this.plan = plan ?? planOf(source);
    this.numbers = fieldNumbers(this.disc);
  }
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
