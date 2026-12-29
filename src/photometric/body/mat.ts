/**
 * The dark growth over a star with life on it, in the body trace. Law and looks: star-life/mat.ts, body/mat.wgsl. Its maps are made on the card, one for each key moment 1.3 days apart, a slice a frame, and lie
 * among the shared tables; between two of them the pattern is blended. The cut that gives the record's cover follows from counts of the same field. Until they are there the star is dimmed evenly by its cover, so its light is right from the first picture on.
 */
import { Table } from '../../engine/table';
import { between, cutOf, MAT, meanOf, PLACES_TRIED } from '../../star-life/mat';
import { growthAt, keyAt, softAt, type StarLife } from '../../star-life/life';
import { CELL } from '../../star-life/old/cell';
import fieldWgsl from '../../shaders/photometric/body/mat-field.wgsl?raw';
import bakeWgsl from '../../shaders/photometric/body/mat-bake.wgsl?raw';
import matWgsl from '../../shaders/photometric/body/mat.wgsl?raw';
import noiseWgsl from '../../shaders/photometric/body/star-noise.wgsl?raw';
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';
import { BallRows, type Bands, type BodyFrame } from './frame';
import type { PartLayer, TracePart } from './parts';
import { radiance } from './planck';
import type { BodyScene, Sphere } from './scene';
import { steps, window } from '../../universe/clock';
import { SOURCE, sunLaws } from './sun-rows';
import { sunLike, sunNow, sunStar } from './sun';
import { LAYER_TEXELS, layers, type TableRoom } from './tables';
import { COLUMNS, ROWS } from './land/heat';

/** Places a side of each face, places in a texel, each at four keys; the layers all six take among the tables, after one of rows. */
export const SIDE = 512, IN_TEXEL = 3, SLOTS = 4, MAT_LAYERS = Math.ceil(6 * SIDE * SIDE / IN_TEXEL / LAYER_TEXELS);
/** Texels made in one pass, and passes a frame: 25,000 places of some 500 noises each. Layers copied in a frame: 1.2 MB. */
const SLICE = 8192, SLICES = 2, ROW = 80, COPIED = 25, PASSES = Math.ceil(6 * SIDE * SIDE / IN_TEXEL / SLICE);
export const MatRows = new Table('MAT', { head: ['ball', 'cut', 'soft', 'cover'], heat: ['r', 'g', 'b', 'side'], keys: ['a', 'b', 'c', 'share'] } as const);
export const WorkRows = new Table('MATWORK', { m: ['x', 'y', 'z', 'rss'], star: ['super', 'hours', 'seed', 'poles'], form: ['days', 'rot', 'own', 'foot'], work: ['first:u32', 'side:u32', 'slot:u32', 'places:u32'] } as const);
export const matBakeCode = `${noiseWgsl}\n${fieldWgsl}\n${bakeWgsl}`;
export const matPart: TracePart = { id: 'mat', module: matWgsl, tables: 1 + MAT_LAYERS, at: { surface: `if (b.star > 0.5 && mat_here(b)) {
  let away_r = b.dist / b.radius; let off = cross(b.dir, m) * (cos_t * away_r) - b.dir * (sin_t * sin_t * away_r); let t = mat_through(off, d, sin_t * away_r < 1.0 && cos_t > 0.0);
  light += through * (1.0 - t) * table_texel(mat_first(), 1u).rgb; through *= t;
}` } };
/** One key moment's map: how far it is made and copied, and the counts its cut follows from. */
interface Key { key: number; rot: number; made: number; copied: number; sieved: boolean; counts: Uint32Array | null; cut: { of: string; at: number } }
const slotOf = (key: number) => ((key % SLOTS) + SLOTS) % SLOTS;
/** What the growth's field needs of its star now; `of` names it. */
export interface MatStarNow { of: string; seed: number; super: number; hours: number; mm: number; poles: readonly { at: readonly number[]; q: number }[]; m: readonly number[] }
export function matStarNow(scene: BodyScene, s: Sphere): MatStarNow {
  const life = scene.life!, now = sunNow(s, scene.time), laws = sunLaws(sunStar(s));
  // A field that is not kept changes with its spots; the pattern then takes it anew every ten days.
  return { of: JSON.stringify([life.growth, life.course, life.hours, s.star!.seed, s.star!.kept ? 'kept' : String(window(scene.time, steps(864000)).number)]), seed: (s.star!.seed >>> 0) % 4096, super: laws.super, hours: life.hours, mm: laws.mm, poles: now.poles, m: now.m };
}

export class MatLayer implements PartLayer {
  readonly part = matPart;
  private pipes?: { bake: GPUComputePipeline; sieve: GPUComputePipeline }; private asked = false; private hopeless = false; private map?: GPUBuffer; private poles?: GPUBuffer; private work: GPUBuffer[] = []; private counted?: GPUBuffer;
  private of = ''; private star?: MatStarNow; private life?: StarLife; private room?: TableRoom; private readonly slots: (Key | null)[] = [null, null, null, null];
  /** Keys the moment needs, most urgent first; after them the one that comes next. */ private need: number[] = []; private shown = false; private gone = false;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {}
  static star(scene: BodyScene): Sphere | undefined { return scene.life?.growth !== undefined && scene.life.cover > 0 ? scene.spheres.find(s => s.id === scene.life!.star && sunLike(s)) : undefined; }
  static wanted(scene: BodyScene): boolean { return !!MatLayer.star(scene); }
  wanted(scene: BodyScene): boolean { return MatLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return []; }
  /** The maps of this moment are still being made. */
  get waits(): boolean { return !this.hopeless && this.star !== undefined && !this.shown; }
  private there(key: number): Key | null { const k = this.slots[slotOf(key)]; return k?.key === key && k.copied >= MAT_LAYERS && k.counts ? k : null; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from: unknown, _air: unknown, room?: TableRoom): void {
    const s = MatLayer.star(scene); if (!room || !s) return;
    const life = scene.life!, star = matStarNow(scene, s); this.room = room; this.life = life;
    if (star.of !== this.of) { this.of = star.of; this.star = star; this.start(); }
    if (room.fresh) for (const k of this.slots) if (k) k.copied = 0;
    const { key, share } = keyAt(scene), all = [key, key + 1, ...share > 0 ? [key + 2] : []], ready = all.map(k => this.there(k)); this.need = [...all, ...share > 0 ? [key + 3] : []];
    let cut = 0, soft: number = MAT.soft, keys = [0, 0, 0], g = 0; this.shown = ready.every(k => k);
    if (this.shown) { const [a, b] = ready as [Key, Key]; g = share; soft = softAt(a.rot + (b.rot - a.rot) * g); cut = this.cutAt(a, life.cover, soft) * (1 - g) + this.cutAt(b, life.cover, soft) * g; ({ cut, soft } = between(cut, soft, meanOf(a.counts!) * (1 - g) + meanOf(b.counts!) * g, g)); keys = [slotOf(key), slotOf(key + 1), slotOf(key + 2)]; }
    else {
      // After a leap of the clock the nearest pattern that is there stands in.
      const near = this.slots.filter((k): k is Key => !!k && !!this.there(k.key)).sort((a, b) => Math.abs(a.key - key) - Math.abs(b.key - key))[0];
      if (near) { soft = softAt(near.rot); cut = this.cutAt(near, life.cover, soft); keys = [slotOf(near.key), slotOf(near.key), slotOf(near.key)]; } this.gone = !near;
    }
    const row = f.order.indexOf(s), own = (c: 0 | 1 | 2) => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(CELL.T, um, bands.z), 0);
    const head = MatRows.write({ head: { ball: row, cut, soft, cover: life.cover }, heat: { r: own(0), g: own(1), b: own(2), side: this.shown || !this.gone ? SIDE : 0 }, keys: { a: keys[0]!, b: keys[1]!, c: keys[2]!, share: g } });
    if (room.fresh) room.put(0, layers(head, 1)); else room.few(0, head);
    // Too small for a disc the star is a point, which no part draws.
    if (s.radiusM / 1e3 / Math.hypot(...f.eyeKm[row]!) * f.focal < POINT_PX) { const o = row * BallRows.rows * 4 + BallRows.float('glow'); for (let c = 0; c < 3; c++) f.balls[o + c]! *= 1 - life.cover; }
  }
  /** The mean over the star is the record's cover. */
  private cutAt(k: Key, cover: number, soft: number): number { const of = `${cover} ${soft}`; if (k.cut.of !== of) k.cut = { of, at: cutOf(k.counts!, cover, soft) }; return k.cut.at; }
  private start(): void {
    const d = this.device, star = this.star!; this.release(); this.slots.fill(null);
    if (!this.asked) {
      this.asked = true; const module = d.createShaderModule({ label: 'mat bake', code: matBakeCode }), pipe = (entryPoint: string) => computePipeline(d, `mat ${entryPoint}`, { label: `mat ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } });
      Promise.all([pipe('bake'), pipe('sieve')]).then(([bake, sieve]) => { this.pipes = { bake: bake!, sieve: sieve! }; this.ready(); }, (e: unknown) => { this.hopeless = true; console.error('The growth over the star cannot be drawn', e); });
    }
    this.map = d.createBuffer({ label: 'mat map', size: 16 * ROW * ROWS * MAT_LAYERS, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); this.counted = d.createBuffer({ label: 'mat counts', size: 4 * 4096, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.poles = d.createBuffer({ label: 'mat poles', size: Math.max(16, 16 * star.poles.length), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(this.poles, 0, Float32Array.from(star.poles.flatMap(p => [...p.at, p.q])));
    // One small block a slice, so that several can go in one submit; the last is the sieve's.
    this.work = Array.from({ length: PASSES + 1 }, () => d.createBuffer({ label: 'mat slice', size: 16 * WorkRows.rows, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  }
  /** The key to work at: the first that is needed and not whole. Its blocks are written when it begins. */
  private next(): Key | null {
    for (const key of this.need) {
      const slot = slotOf(key), k = this.slots[slot]; if (k?.key === key) { if (k.copied < MAT_LAYERS || !k.sieved) return k; continue; }
      const { days, rot, seed } = growthAt(this.life!, key), star = this.star!; this.work.forEach((b, i) => this.device.queue.writeBuffer(b, 0, WorkRows.write({ m: { x: star.m[0]!, y: star.m[1]!, z: star.m[2]!, rss: SOURCE }, star: { super: star.super, hours: star.hours, seed: star.seed, poles: star.poles.length },
        form: { days, rot, own: seed, foot: i < PASSES ? MAP_FOOT : SIEVE_FOOT }, work: { first: i < PASSES ? i * SLICE : 0, side: SIDE, slot, places: PLACES_TRIED } })));
      return this.slots[slot] = { key, rot, made: 0, copied: 0, sieved: false, counts: null, cut: { of: '', at: 0 } };
    }
    return null;
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    this.read(); if (!this.pipes || !this.map || !this.room || !this.life) return; const k = this.next(); if (!k) return; const d = this.device;
    const run = (label: string, pipe: GPUComputePipeline, buffers: readonly (readonly [number, GPUBuffer])[], groups: number) => { const p = enc.beginComputePass({ label }); p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: buffers.map(([binding, buffer]) => ({ binding, resource: { buffer } })) })); p.dispatchWorkgroups(groups); p.end(); between?.(); };
    if (!k.sieved) {
      enc.clearBuffer(this.counted!); run('mat sieve', this.pipes.sieve, [[0, this.work[PASSES]!], [1, this.poles!], [3, this.counted!]], PLACES_TRIED / 16); k.sieved = true;
      const back = d.createBuffer({ label: 'mat counts read', size: 4 * 4096, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }); enc.copyBufferToBuffer(this.counted!, 0, back, 0, 4 * 4096);
      this.asking = { k, back };
    } else if (k.made < PASSES) for (let n = 0; n < SLICES && k.made < PASSES; n++, k.made++) run('mat bake', this.pipes.bake, [[0, this.work[k.made]!], [1, this.poles!], [2, this.map]], SLICE / 16);
    else { const n = Math.min(COPIED, MAT_LAYERS - k.copied); this.room.copy(enc, this.map, k.copied, 1 + k.copied, n); k.copied += n; }
    this.ready();
  }
  /** Counts copied in the picture before, whose work has been sent by now. */
  private asking: { k: Key; back: GPUBuffer } | null = null;
  private read(): void {
    if (!this.asking) return; const { k, back } = this.asking; this.asking = null;
    back.mapAsync(GPUMapMode.READ).then(() => { k.counts = new Uint32Array(back.getMappedRange().slice(0)); this.ready(); }, (e: unknown) => { this.hopeless = true; console.error('The cover of the growth could not be read', e); }).finally(() => back.destroy());
  }
  private release(): void { retire(this.device, this.map, this.poles, this.counted, ...this.work); this.map = this.poles = this.counted = undefined; this.work = []; }
  destroy(): void { this.asking?.back.destroy(); this.asking = null; this.release(); }
}
/** trace.wgsl. */
const POINT_PX = 0.5;
/** What one place of the map covers, radii: fine enough for all the field has. */
const MAP_FOOT = .001;
/** The study looked for its cut at 40,000 places, each as coarse as this. */
const SIEVE_FOOT = .02;
if (COLUMNS > ROW) throw new Error('The rows of the tables have grown past the map of the growth');
