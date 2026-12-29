/** Astrophage in the clouds of the world it quarries, in the body trace (body/quarry.wgsl; law: star-life/quarry.ts). Its maps are made face by face in workers, one for each tenth of a day; between two of them the wind carries both. They lie in the one texture the trace has left (binding 21). */
import type { Jobs } from '../../engine/jobs';
import { STAR_LIFE } from '../../star-life/life';
import { CELL, DAY } from '../../star-life/old/cell';
import { KEEPS, MAP, axesFor, cleanAt, cloudK, crowdDepth } from '../../star-life/quarry';
import { steps, window } from '../../universe/clock';
import quarryWgsl from '../../shaders/photometric/body/quarry.wgsl?raw';
import { retire } from '../gpu/retired';
import type { Bands, BodyFrame } from './frame';
import type { V3 } from './light';
import type { PartLayer, TracePart } from './parts';
import { radiance } from './planck';
import type { BodyScene } from './scene';

export const quarryPart: TracePart = { id: 'quarry', module: quarryWgsl, at: { leaving: 'if (quarry_here(b)) { return quarry_leaving(b, normal, mu); }' } };
interface Face { made: Float32Array | null }
const FACES = [0, 1, 2, 3, 4, 5] as const;
export class QuarryLayer implements PartLayer {
  readonly part = quarryPart; readonly brief = true as const;
  private readonly texture: GPUTexture; /** Maps by key, face by face, and which two lie in the texture. */ private readonly maps = new Map<number, Face[]>(); private laid: [number, number] = [NaN, NaN]; private lacking = false;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void, private readonly jobs: () => Jobs) { this.texture = device.createTexture({ label: 'crowd in the clouds', format: 'r32uint', size: [3 * MAP, 4 * MAP + 1], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); }
  static wanted(scene: BodyScene): boolean { return !!scene.life?.quarry; }
  wanted(scene: BodyScene): boolean { return QuarryLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 21, resource: this.texture.createView() }]; }
  get waits(): boolean { return this.lacking; }
  private whole(key: number): boolean { return !!this.maps.get(key)?.every(f => f.made); }
  write(f: BodyFrame, bands: Bands, scene: BodyScene): void {
    const l = scene.life!, row = f.order.findIndex(b => b.id === l.world), world = f.order[row], star = scene.spheres.find(b => b.id === l.star); if (!world || !star) return;
    const w = window(scene.time - l.from, steps(KEEPS * DAY)), key = Number(w.number), depth = l.cover > 0 ? crowdDepth(l, world.radiusM) * (l.flying?.out ?? 1) : 0, need = depth > 0 ? [key, ...w.share > 0 ? [key + 1] : []] : [];
    if (depth > 0) this.fetch([...need, key + 1]);
    this.lacking = !need.every(k => this.whole(k));
    // Until the maps of this moment are there the last ones go on with the wind.
    if (!this.lacking) need.forEach((k, slot) => this.lay(k, slot as 0 | 1));
    const [a, b] = this.laid, now = key + w.share, has = Number.isFinite(a), share = this.lacking || b !== a + 1 ? 0 : Math.min(1, Math.max(0, now - a)), d = [0, 1, 2].map(i => star.position[i]! - world.position[i]!), own = axesFor([d[0]!, -d[1]!, d[2]!]).map(r => f.view([r[0], -r[1], r[2]])) as unknown as [V3, V3, V3];
    const mean = (g: (um: number) => number) => bands.channels.map(c => { const all = c.reduce((s, [, x]) => s + x, 0) || 1; return c.reduce((s, [um, x]) => s + x / all * g(um / (1 + bands.z)), 0); }), heat = (K: number) => bands.channels.map(c => c.reduce((s, [um, x]) => s + x * radiance(K, um, bands.z), 0));
    // While there is no map the whole ball has the mean of its crowd: at least its light is near the truth.
    this.device.queue.writeTexture({ texture: this.texture, origin: [0, 4 * MAP] }, Float32Array.of(row, has ? MAP : 0, depth, share, ...own[0], has ? (now - a) * KEEPS : 0, ...own[1], has ? (now - a - 1) * KEEPS : 0, ...own[2], 0, ...mean(cleanAt), 0, ...heat(CELL.T), 0, ...heat(cloudK(0)), 0, ...heat(cloudK(1)), 0), { bytesPerRow: 128 }, [32, 1]);
  }
  private fetch(keys: readonly number[]): void {
    const jobs = this.jobs(), names = new Map<string, Face>(); for (const k of keys) if (!this.maps.has(k)) this.maps.set(k, FACES.map(() => ({ made: null })));
    for (const k of [...this.maps.keys()]) if (!keys.includes(k) && !this.laid.includes(k)) this.maps.delete(k);
    for (const [k, faces] of this.maps) faces.forEach((x, face) => { if (!x.made) names.set(jobs.ask(STAR_LIFE, 'crowd', { key: k, face }, keys.indexOf(k) === 0 ? 80 : 40), x); });
    jobs.begin(STAR_LIFE);
    for (const d of jobs.take<{ map: Float32Array }>(STAR_LIFE, 1e7)) { const x = names.get(d.key); if (x) { x.made = d.made.map; this.ready(); } }
  }
  private lay(key: number, slot: 0 | 1): void {
    if (this.laid[slot] === key) return; this.laid[slot] = key; if (!slot && this.laid[1] !== key + 1) this.laid[1] = NaN;
    this.maps.get(key)!.forEach((x, i) => this.device.queue.writeTexture({ texture: this.texture, origin: [i % 3 * MAP, (Math.floor(i / 3) + 2 * slot) * MAP] }, x.made! as Float32Array<ArrayBuffer>, { bytesPerRow: 4 * MAP }, [MAP, MAP]));
  }
  destroy(): void { retire(this.device, this.texture); }
}
