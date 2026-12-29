/**
 * The old weather in the engine's picture: the worker that keeps the climate (desk.ts), the maps and the star depth made on the chip in tiles, and the march, a few tiles a
 * frame, whose planes the body trace reads (march/picture.wgsl). While the view moves, whole pictures of a quarter the size and a wider angle are made one after another, and the
 * trace carries the last one along (old-weather.wgsl `old_read`); a view that stands gets its own, which gathers rays until it has `RAYS`. That one is as large as the view and there is one of it: tiles are
 * drawn beside each other on a small sheet and copied to their places. It comes in over what was carried, and is given back when the view moves on.
 * Directions here are on the old makers' axes (body/land/made.ts `onOld`).
 */
import { computePipeline } from '../photometric/gpu/pipelines';
import { retire } from '../photometric/gpu/retired';
import { takeTurn } from '../photometric/gpu/turns';
import { noteFault, spawn } from '../core/spawn';
import { deviceMemoryBudget } from '../photometric/gpu/memory-budget';
import { fromMaps, MapMaker, pageBytes, ROOM, ROOMS, wordRooms, type Box, type Source } from './columns/maps';
import { FINE_WIDE } from './core';
import { LAND_FINE, type Ask, type Tell, type World } from './desk';
import { hillsAt, placed, shareFor } from './place';
import { CloudBricks, type BrickEye, type Ground } from './cloud-bricks';
import { ShineSet } from './shine-set';
import type { GrowAt, ShineAt } from './core';
import { frameAt, marchWords, MARCH_BYTES, pictureCode, pictureWords, PICTURE_BYTES, PICTURE_LAYERS, skyWords, SKY_BYTES, spanCount, type SheetAt, type V3, type VolAt } from './march/sky';
import { DomeMaker } from './march/dome-maker';
import { TowardMaker, volBytes } from './march/toward';

export { fromMaps };
/** Rays a pixel of a view that stands; pixels across a tile, a pass each. A tile of 32 took 113 ms on the chip from a plane at 9 km, where low rays run through whole decks of cloud; no piece may take 100. */
export const RAYS = 16, ACROSS = 16;
/** Tiles in a row of the sheet (picture.wgsl SHEET). */
const SHEET = 16;
/** A picture over new maps does not begin anew: each ray counts as one of so many, and there are so many times the rays; what the old maps gave is then under 2 %. */
const OVER = 8, TIMES = 2;
/** Of a moving view: a new ray counts as one of so many beside what the picture before saw there. */
export const CARRIED = 4;
/** Time in which the picture of a view that stands comes in over what was carried, ms. */
export const COMES_MS = 400;
/** Pictures of a moving view: so much smaller, and seen so much wider, that its edges are there when it turns. One pixel of each four is traced in one of them, the others are carried on (picture.wgsl `keep`). */
export const COARSE = 2, WIDER = 1.3;
/** Time that a frame's tiles may take, ms, and how many they are at most. */
const AIM_MS = 12, MOST = 256;
/** Tiles for the next frame from what the last ones took: fewer at once, more step by step. */
/** The rest of a picture's work, ms, with one tile in it: what the last frame of one tile took, or a shorter one since. When that work grows, the tiles go down to one, and it is measured anew. */
export const restOf = (rest: number, sent: number, ms: number) => sent > 1 ? Math.min(rest, ms) : ms;
/** `ms`: what this frame's tiles took; not the picture's other work, of which a tile fewer would save nothing. */
export const nextTiles = (sent: number, ms: number) => Math.min(Math.max(ms > AIM_MS ? Math.floor(sent * Math.max(AIM_MS / ms, 0.25)) : sent + Math.ceil(sent / 4), 1), MOST);
/** Bytes of maps at most: a tenth of what the engine allows itself on this machine, in whole buffers. New maps are made beside the old ones, so for a while there are twice as many. */
export const mapBytes = (budget = deviceMemoryBudget().budgetBytes) => ROOM * Math.min(Math.max(Math.floor(budget / 10 / ROOM), 1), ROOMS);
type Question = Ask extends infer A ? A extends { id: number } ? Omit<A, 'id'> : never : never;
export interface Eye { at: V3; altKm: number; /** right, down, back */ axes: readonly [V3, V3, V3]; focalPx: number; width: number; height: number; star: V3; shares: readonly (readonly number[])[] }
export interface Files { air: () => Promise<ArrayBuffer>; state?: () => Promise<ArrayBuffer>; /** Tables of the light of grown clouds: the air, drops, the air's own light. */ light?: readonly (() => Promise<ArrayBuffer>)[] }
/** Under this height of the eye water mirrors the dome, km: above it the sea is that of the old clouds (old-weather.wgsl OLD_SEA_M). New maps are laid at the same height (place.ts), so the dome comes with them. */
export const MIRROR_KM = 2;
/** Pieces of the maps sent before they are waited for: each takes the chip 2 ms at most. */
const PIECES = 8;
/** `planes`: one that is written where it stands, or two, of which `at` is the one that was written last, whole. */
interface Plates { width: number; height: number; planes: GPUTexture[]; at: number; /** Of a moving view: the eye of the picture at `at`, and how many went on from each other up to it. */ eye?: Eye; run?: number }
/** A picture in the making. `of`: the view that stands, or empty for one of a moving view. */
interface Job { eye: Eye; pair: Plates; of: string; held: number; tile: number; /** Over a picture of this view from the maps before. */ over: boolean }
const raysOf = (j: Job) => j.over ? TIMES * RAYS : RAYS;
/** The small picture under one of the view's size, for the time that this one comes in over it: rows of a piece, of which so many stand beside each other as it is smaller, and the width they need. */
const strip = (small: { width: number; height: number }) => ({ rows: Math.ceil(small.height / COARSE), wide: COARSE * small.width });
export interface Shown { eye: Eye; texture: GPUTexture; /** The view it is of, where it stood. */ of: string }
/** The view of a picture made while moving. */
export const coarseOf = (v: Eye): Eye => { const width = Math.max(Math.ceil(v.width / COARSE), 8), height = Math.max(Math.ceil(v.height / COARSE), 8); return { ...v, width, height, focalPx: v.focalPx * width / v.width / WIDER }; };
/** Where the picture's eye was, seen from the eye of now: its axes on those of the view, and its place, km. */
export function carried(was: Eye, now: Eye, radiusKm: number): { axes: V3[]; moved: V3 } {
  const on = (v: readonly number[]) => now.axes.map(a => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as unknown as V3, place = (e: Eye) => e.at.map(x => x * (radiusKm + e.altKm)), a = place(was), b = place(now);
  return { axes: was.axes.map(on), moved: on(a.map((x, i) => x - b[i]!)) };
}
interface Block { name: string; at: V3; sheets: SheetAt[]; vols: VolAt[]; flow: V3; star: V3; /** Of the first page, over three buffers; and of the second, in one. */ words: GPUBuffer[]; wide: GPUBuffer; spans: GPUBuffer; toward: GPUBuffer; /** The sky over the water under the eye, where it is near enough to mirror it. */ dome: GPUTexture | null }

export class WeatherLayer {
  private worker: Worker | null = null; private readonly waits = new Map<number, { done: (t: Tell) => void; lost: (e: Error) => void }>(); private last = 0;
  private ready = false; private failed = false; private making = false; private gone = false; private block: Block | null = null;
  private pipe: GPUComputePipeline | null = null; private maps: MapMaker | null = null; private stars: TowardMaker | null = null; private domes: DomeMaker | null = null; private lumps: GPUBuffer | null = null; private air: GPUBuffer | null = null;
  private readonly sky: GPUBuffer; private readonly way: GPUBuffer; private pictures: GPUBuffer[] = []; private full: Plates | null = null; private coarse: Plates | null = null; private sheet: GPUTexture | null = null; /** Every texture of pictures that is there. */ private readonly plates = new Set<GPUTexture>(); private view: Eye | null = null; private key = ''; private job: Job | null = null; private shown: Shown | null = null; /** What `shown` comes in over, and since when. */ private under: { was: Shown; since: number } | null = null; private tiles = 1; private timing = false; private steady = 0;
  private towers: CloudBricks | null = null; private light: ShineSet | null = null;
  /** The sea under this weather (surface.ts), once it is there. */
  surface: Uint8Array<ArrayBuffer> | null = null;
  /** Share of the climate's work that is done. */
  done = 0;
  constructor(private readonly device: GPUDevice, private readonly world: World & { made?: 'first-earth'; radiusKm: number; topKm: number; /** Clouds to grow in voxels: at one place (cloud-bricks.ts). */ grow?: readonly GrowAt[]; /** And their own light. */ shine?: ShineAt }, private readonly files: Files, private readonly again: () => void, /** Where grown clouds stand: the engine's one tree, and their pool of bricks. */ private readonly ground: () => Ground) {
    const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST; this.sky = device.createBuffer({ label: 'weather sky', size: SKY_BYTES, usage: U }); this.way = device.createBuffer({ label: 'weather march', size: MARCH_BYTES, usage: U });
    void this.open().catch((e: unknown) => { this.fail(e); });
  }
  private fail(e: unknown): void { if (this.gone) return; this.failed = true; noteFault('The old weather cannot be drawn.', e instanceof Error ? e.stack ?? e.message : String(e)); this.again(); }
  private ask(q: Question, give: Transferable[] = []): Promise<Tell> {
    this.worker ??= this.start(); const id = ++this.last;
    return new Promise((done, lost) => { this.waits.set(id, { done, lost }); this.worker!.postMessage({ id, ...q }, give); });
  }
  private start(): Worker {
    const w = spawn('old weather', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), why => { const all = [...this.waits.values()]; this.waits.clear(); this.worker?.terminate(); this.worker = null; for (const x of all) x.lost(Error(why)); });
    w.onmessage = ({ data }: MessageEvent<Tell>) => {
      if ('done' in data) { this.done = data.done; return; }
      const x = this.waits.get(data.id); this.waits.delete(data.id); if ('none' in data) x?.lost(Error(data.none)); else x?.done(data);
    };
    return w;
  }
  private async open(): Promise<void> {
    const d = this.device, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, { made, radiusKm, topKm, grow, shine, ...world } = this.world, towers = !!grow?.length, tables = towers && shine ? await Promise.all((this.files.light ?? []).map(f => f())) : []; void radiusKm; void topKm;
    const [air, shipped, pipe, maps, stars, domes] = await Promise.all([this.files.air(), this.files.state?.(), computePipeline(d, 'old weather', { label: 'old weather', layout: 'auto', compute: { module: d.createShaderModule({ label: 'old weather', code: pictureCode(towers, tables.length > 0) }), entryPoint: 'draw' } }), MapMaker.make(d), TowardMaker.make(d, towers), DomeMaker.make(d, towers)]);
    const lumps = await this.ask({ lumps: true }); if (this.gone || !('lumps' in lumps)) return;
    const put = (label: string, b: ArrayBuffer) => { const o = d.createBuffer({ label, size: b.byteLength, usage: S }); d.queue.writeBuffer(o, 0, b); return o; };
    this.air = put('weather air', air); this.lumps = put('weather billows', lumps.lumps.buffer);
    await this.ask({ world, ...(made ? { made } : {}), ...(shipped ? { shipped } : {}) }, shipped ? [shipped] : []); if (this.gone) return;
    const sea = await this.ask({ surface: this.world.radiusKm }); if (this.gone || !('surface' in sea)) return;
    if (towers) { const t = await this.ask({ grow: grow!, ...(tables.length ? { shine: { at: shine!, tables } } : {}) }, tables); if (this.gone || !('stocks' in t)) return; const of = [false, true].map(s => { const i = grow!.findIndex(g => g.storms === s); return i < 0 ? null : [grow![i]!, t.stocks[i]!] as const; });
      this.towers = new CloudBricks(d, { radiusKm, hours: this.world.hours }, of, this.ground, async (block, bricks) => { const got = await this.ask({ pour: of[block]![1].id, bricks }); if (!('most' in got)) throw new Error('no bricks came'); return got; }, this.again); if (t.shone) this.light = new ShineSet(d, radiusKm, shine!, t.shone); }
    this.surface = sea.surface; this.pipe = pipe; this.maps = maps; this.stars = stars; this.domes = domes; this.ready = true; this.again();
  }
  /** Weather, maps, or rays of the view that stands are still to come. */
  get waiting() { return !this.failed && (!this.block || this.making || !!this.towers && (!this.brought || this.towers.due) || this.job?.of !== this.key || this.job.held < raysOf(this.job) || !!this.under); }
  /** The picture to show: of this view, or the last whole one, to be carried along. Null before there is any. */
  get picture(): (Shown & { /** Share of what is seen that is this view's own: 1, 0, or between them while it comes in over the small one of `eye`, in the strip of the same texture. */ same: number }) | null {
    const s = this.shown, u = this.under; if (!s) return null; if (s.of !== this.key) return { ...s, same: 0 };
    return u ? { eye: u.was.eye, texture: s.texture, of: s.of, same: Math.min(Math.max((performance.now() - u.since) / COMES_MS, 1e-3), 0.999) } : { ...s, same: 1 };
  }

  /** The sky for the water below, on the old makers' axes at the point under the eye. */
  get dome(): GPUTexture | null { return this.block?.dome ?? null; }
  /** Its east, north and up on the axes of a view. */
  domeWays(v: Eye): V3[] { const at = this.block!.at; return [...frameAt(at), at].map(a => v.axes.map(x => x[0] * a[0] + x[1] * a[1] + x[2] * a[2]) as unknown as V3); }

  /** Once a frame. */
  update(v: Eye): void {
    this.frames++; if (this.failed || !this.ready) return;
    const now = JSON.stringify([v.at, v.altKm, v.axes, v.focalPx, v.width, v.height, v.star, v.shares]), last = this.view, s = this.shown;
    // Another place altogether, or other colours: the last picture says nothing of it.
    if (s && last && (JSON.stringify(s.eye.shares) !== JSON.stringify(v.shares) || Math.hypot(...carried(s.eye, v, this.world.radiusKm).moved) > 0.5 * v.altKm + 5)) { this.shown = null; this.under = null; if (this.coarse) this.coarse.run = 0; }
    const came = this.under ? (performance.now() - this.under.since) / COMES_MS : 1; if (came >= 1) this.under = null;
    // Moved on while it came in: what more of was seen is carried.
    if (this.under && now !== this.key) { if (came < 0.5) this.shown = this.under.was; this.under = null; }
    this.view = v; if (this.towers) { this.brought = this.towers.want(this.eyes(v)); if (this.block && this.towers.due && !this.job?.tile) { this.towers.settle(); if (this.job?.of) this.job = null; } } this.wantBlock(v);
    if (now !== this.key) { this.key = now; this.steady = 0; } else this.steady++;
    if (this.waiting) this.again();
  }
  /** All bricks that this view wants have come. */
  private brought = false; private flown: { at: V3; altKm: number; ms: number } | null = null;
  private brick(v: Eye): BrickEye { return { at: v.at, altKm: v.altKm, pix: 1 / v.focalPx }; }
  /** The eye of now, and where it will be in half a second and in one as it moves. */
  private eyes(v: Eye): BrickEye[] {
    const now = this.brick(v), ms = performance.now(), was = this.flown; this.flown = { at: v.at, altKm: v.altKm, ms }; const gone = was ? ms - was.ms : 0; if (!was || gone > 500 || gone <= 0) return [now];
    const on = (k: number): BrickEye => { const at = v.at.map((x, i) => x + (x - was.at[i]!) * k), l = Math.hypot(...at); return { ...now, at: at.map(x => x / l) as unknown as V3, altKm: v.altKm + (v.altKm - was.altKm) * k }; };
    return was.altKm === v.altKm && was.at.every((x, i) => x === v.at[i]) ? [now] : [now, on(500 / gone), on(1000 / gone)];
  }
  private laid(old: Plates | null, width: number, height: number, n: number, under?: { rows: number; wide: number }): Plates {
    if (old?.width === width && old.height === height) return old;
    const planes = Array.from({ length: n }, () => this.device.createTexture({ label: 'old weather', format: 'rgba16float', size: [Math.max(width, under?.wide ?? 0), height + (under?.rows ?? 0), PICTURE_LAYERS], usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING }));
    for (const t of planes) this.plates.add(t); return { width, height, planes, at: 0 };
  }
  /** What is made next: the view that stands, once the trace has drawn it and knows its ground; else the next small one. */
  private next(v: Eye): Job {
    const j = this.job, stands = this.steady >= 2, s = this.shown;
    if (j && (j.of === this.key || !j.of && (j.tile > 0 || !stands))) return j;
    // One picture of the view's size is written where it stands: while it is still shown of the view before, a small one comes first.
    const busy = !!s && s.of !== this.key && !this.coarse?.planes.includes(s.texture);
    if (stands && !busy) { this.full = this.laid(this.full, v.width, v.height, 1, strip(coarseOf(v))); return { eye: v, pair: this.full, of: this.key, held: 0, tile: 0, over: s?.of === this.key }; }
    const eye = coarseOf(v); this.coarse = this.laid(this.coarse, eye.width, eye.height, 2); return { eye, pair: this.coarse, of: '', held: 0, tile: 0, over: false };
  }
  /** Gives back the pictures that nothing shows and nothing writes: that of the view's size as soon as it moves. */
  private spare(): void {
    if (this.steady < 2 && this.job?.pair !== this.full) this.full = null;
    const keeps = new Set([...this.full?.planes ?? [], ...this.coarse?.planes ?? [], this.shown?.texture]);
    for (const t of this.plates) if (!keeps.has(t)) { this.plates.delete(t); retire(this.device, t); }
  }
  /** New maps where the eye has left the middle of the old ones, or the star another place in its sky. */
  private wantBlock(v: Eye): void {
    const b = this.block, R = this.world.radiusKm, want = placed(v.at, v.axes[2].map(x => -x) as unknown as V3, v.altKm, R, shareFor(v.altKm, this.device.limits.maxStorageBufferBindingSize < ROOM ? this.device.limits.maxStorageBufferBindingSize : mapBytes()));
    const away = (x: V3, y: V3) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
    if (this.making || b && b.name === want.name && away(b.sheets[0]!.c, want.sheets[0]!.c) * R < 0.2 * want.sheets[0]!.half && away(b.star, v.star) < 4e-3) return;
    this.making = true; void this.lay(v, want).catch((e: unknown) => { this.fail(e); }).finally(() => { this.making = false; this.again(); });
  }
  /** ms that each part of the last maps took, for the bench: the second page, the first, the depth toward the star. */
  took: Record<string, number> = {};
  private frames = 0;
  /**
   * New maps, a part at a time, each beside its own old one alone: the wide page, the near page, the depth toward the star. Between two parts the clouds are drawn from the pages that stand, and what was
   * replaced is given back before the next part is made. Where only the star has moved the pages stay. Nothing else on this device that takes turns is held twice at the same time.
   */
  private async lay(v: Eye, want: ReturnType<typeof placed>): Promise<void> {
    const d = this.device, R = this.world.radiusKm, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, fresh: { destroy(): void }[] = [];
    const buffer = (label: string, size: number, usage = S) => { const b = d.createBuffer({ label, size, usage }); fresh.push(b); return b; }, alive = () => { if (this.gone) throw new Error('the scene has gone'); };
    let sent = 0; const rest = async () => { if (++sent % PIECES) return; await d.queue.onSubmittedWorkDone(); alive(); }, had = this.block, away = (x: V3, y: V3) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * R;
    const stays = !!had && had.name === want.name && had.sheets.length === want.sheets.length && away(had.sheets[0]!.c, want.sheets[0]!.c) < 0.2 * want.sheets[0]!.half;
    try {
      const flow = await this.ask({ flowAt: v.at }), storms = await this.ask({ storms: true }); if (!('flow' in flow) || !('storms' in storms)) return;
      const from: Source = { fineWide: this.world.wide ?? FINE_WIDE, landWide: this.world.made ? LAND_FINE : 1152, radiusKm: R, hours: this.world.hours, cut: async (fine: Box, land: Box) => { const t = await this.ask({ window: { fine, land } }); if (!('fine' in t)) throw new Error('no weather came'); return t; },
        storms: storms.storms, stormy: async (s, x, y, across) => { const t = await this.ask({ stormy: s, x, y, across }); if (!('runs' in t)) throw new Error('no storm came'); return t; }, ...(this.towers ? { grown: { ...(this.towers.heaps ? { heaps: this.towers.heaps } : {}), ...(this.towers.storms ? { storms: this.towers.storms } : {}) } } : {}) };
      // What will stand: first the old pages, then one new one after the other. Without old ones nothing is shown before all is there.
      let now: Block = had ?? { name: want.name, at: v.at, sheets: [], vols: [], flow: flow.flow, star: v.star, words: [], wide: buffer('weather maps', 32), spans: buffer('weather clear tables', 32), toward: buffer('weather star depth', 16), dome: null };
      const swap = async (next: Block) => {
        const old = now, keeps = new Set<unknown>([...next.words, next.wide, next.spans, next.toward, next.dome]), gone = [...old.words, old.wide, old.spans, old.toward, old.dome].filter(x => x && !keeps.has(x)); now = next; if (!had) { for (const x of gone) x!.destroy(); return; }
        this.block = next; this.job = null; for (const x of keeps) { const i = fresh.indexOf(x as GPUBuffer); if (i >= 0) fresh.splice(i, 1); } retire(d, ...gone); this.again();
        // Given back with a frame's end; the next part is not begun before.
        for (const until = this.frames + 2; this.frames < until;) { await new Promise(r => setTimeout(r, 8)); alive(); } await d.queue.onSubmittedWorkDone();
      };
      const alone = async (f: () => Promise<void>) => { if (!had) return f(); const give = await takeTurn(d); try { alive(); await f(); } finally { give(); } }, page = (i: 0 | 1, s: SheetAt) => alone(() => draw(i, s));
      const draw = async (i: 0 | 1, s: SheetAt) => {
        const sheets = [...now.sheets]; sheets[i] = s; if (want.sheets.length === 1) sheets.length = 1; const bytes = pageBytes(s.size), t = performance.now(); if (i && bytes > ROOM) throw new Error('the wide page is more than one buffer');
        const rooms = wordRooms(bytes).map(n => buffer('weather maps', n)), first = sheets.map((_, k) => sheets.slice(0, k).reduce((q, x) => q + spanCount(x.size), 0)), spans = buffer('weather clear tables', 4 * sheets.reduce((q, x) => q + spanCount(x.size), 0));
        const other = 1 - i, kept = sheets[other]; if (kept && now.sheets[other] === kept) { const at = now.sheets.slice(0, other).reduce((q, x) => q + spanCount(x.size), 0), enc = d.createCommandEncoder({ label: 'weather clear tables' }); enc.copyBufferToBuffer(now.spans, 4 * at, spans, 4 * first[other]!, 4 * spanCount(kept.size)); d.queue.submit([enc.finish()]); }
        await this.maps!.lay(from, s, rooms, 0, spans, first[i]!, rest); await d.queue.onSubmittedWorkDone(); this.took[i ? 'wide page' : 'near page'] = Math.round(performance.now() - t);
        await swap({ ...now, name: want.name, sheets, spans, flow: flow.flow, ...i ? { wide: rooms[0]! } : { words: rooms, ...(want.sheets.length === 1 && now.sheets.length > 1 ? { wide: buffer('weather maps', 32) } : {}) } }); if (i) for (const x of rooms.slice(1)) x.destroy();
      };
      if (!stays) {
        // The first page has to stand before a second can: on an empty layer the order does not matter to the eye.
        if (!now.sheets.length) await page(0, want.sheets[0]!); else if (want.sheets[1]) await page(1, want.sheets[1]);
        if (!had) { if (want.sheets[1]) await page(1, want.sheets[1]); } else await page(0, want.sheets[0]!);
      }
      await alone(async () => {
        const t = performance.now(), sky = buffer('weather sky, new', SKY_BYTES, U), way = buffer('weather march, new', MARCH_BYTES, U), toward = buffer('weather star depth', Math.max(want.vols.reduce((q, x) => q + volBytes(x), 0), 16)); let dome: GPUTexture | null = null;
        d.queue.writeBuffer(sky, 0, skyWords({ ...this.like, eye: v.at, flow: flow.flow, sheets: now.sheets }));
        if (this.towers) { await this.towers.whole(this.brick(v), !had); alive(); } const stand = this.towers?.entries(this.brick(v), flow.flow, 1) ?? [];
        if (want.vols.length) await this.stars!.fill({ eye: v.at, star: v.star, vols: want.vols }, [sky, now.words[0]!, now.spans, this.lumps!], [now.words[1]!, now.words[2]!, now.wide], toward, rest, stand);
        await d.queue.onSubmittedWorkDone(); this.took['star depth'] = Math.round(performance.now() - t);
        // Height of the old skies' eye; the light is that of the dome's own star and bands.
        if (v.altKm < MIRROR_KM) {
          d.queue.writeBuffer(way, 0, marchWords({ radiusKm: R, eye: v.at, star: v.star, quality: 1, vols: want.vols }));
          const buffers: [number, GPUBuffer][] = [[0, sky], [1, now.words[0]!], [2, now.spans], [3, this.lumps!], [4, way], [5, this.air!], [6, toward], [11, now.words[1]!], [12, now.words[2]!], [13, now.wide]];
          dome = await this.domes!.draw([...buffers.map(([binding, buffer]) => ({ binding, resource: { buffer } })), ...stand], v.shares, 0.03, async () => { await d.queue.onSubmittedWorkDone(); alive(); }); fresh.push(dome);
        }
        sky.destroy(); way.destroy(); const last: Block = { ...now, at: v.at, vols: want.vols, star: v.star, toward, dome };
        if (had) await swap(last); else { now.toward.destroy(); this.block = last; this.job = null; } fresh.length = 0; Object.assign(globalThis, { __weatherTook: { ...this.took } });
      });
    } catch (e) { for (const b of fresh) b.destroy(); throw e; }
  }
  private get like() { return { radiusKm: this.world.radiusKm, topKm: this.world.topKm, hours: this.world.hours }; }

  /** A few tiles. `ends`: distances of the trace's last picture, in km (0: none); they count for the view that stands. */
  encode(enc: GPUCommandEncoder, ends: GPUTexture, between?: () => void): void {
    const b = this.block, view = this.view, d = this.device; if (!b || !view || !this.pipe) return;
    const j = this.job = this.next(view), v = j.eye, P = j.pair; this.spare(); if (j.held >= raysOf(j)) return;
    if (j.tile === 0) { d.queue.writeBuffer(this.sky, 0, skyWords({ ...this.like, eye: v.at, flow: b.flow, sheets: b.sheets })); d.queue.writeBuffer(this.way, 0, marchWords({ radiusKm: this.world.radiusKm, eye: v.at, star: v.star, quality: 1, vols: b.vols })); }
    const across = j.of ? ACROSS : 2 * ACROSS, wide = Math.ceil(v.width / across), count = wide * Math.ceil(v.height / across), most = Math.min(this.tiles, count - j.tile), into = (P.at + 1) % P.planes.length;
    const sheet = this.sheet ??= d.createTexture({ label: 'old weather', format: 'rgba16float', size: [2 * ACROSS * SHEET, 2 * ACROSS * Math.ceil(MOST / SHEET), PICTURE_LAYERS], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC }), planes = (t: GPUTexture): GPUTextureView => t.createView({ dimension: '2d-array' });
    while (this.pictures.length < most) this.pictures.push(d.createBuffer({ label: 'weather picture', size: PICTURE_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    const places = Array.from({ length: most }, (_, k) => [(j.tile + k) % wide * across, Math.floor((j.tile + k) / wide) * across] as const);
    const stand = [...this.towers?.entries({ ...this.brick(view), at: v.at, altKm: v.altKm }, b.flow, 0) ?? [], ...this.light?.entries(v.at) ?? []];
    for (const [k, [x, y]] of places.entries()) {
      if (k) between?.(); const u = this.pictures[k]!; d.queue.writeBuffer(u, 0, pictureWords({ ...v, held: j.held, ...j.over ? { weigh: OVER - 1 } : {}, x, y, slot: k, ends: !!j.of, hills: hillsAt(v.altKm), ...!j.of ? { thin: true, nth: this.moves % RAYS, ...P.run && P.eye?.focalPx === v.focalPx ? { was: { ...P.eye, share: 1 / Math.min(P.run + 1, CARRIED), radiusKm: this.world.radiusKm } } : {} } : {} }));
      const pass = enc.beginComputePass({ label: 'old weather' }); pass.setPipeline(this.pipe);
      pass.setBindGroup(0, d.createBindGroup({ label: 'old weather', layout: this.pipe.getBindGroupLayout(0), entries: [...[this.sky, b.words[0]!, b.spans, this.lumps!, this.way, this.air!, b.toward, u].map((x, binding) => ({ binding, resource: { buffer: x } })), { binding: 8, resource: planes(P.planes[P.at]!) }, { binding: 9, resource: planes(sheet) }, { binding: 10, resource: ends.createView() }, { binding: 11, resource: { buffer: b.words[1]! } }, { binding: 12, resource: { buffer: b.words[2]! } }, { binding: 13, resource: { buffer: b.wide } }, ...stand] }));
      pass.dispatchWorkgroups(ACROSS / 4, ACROSS / 4); pass.end();
    }
    for (const [k, [x, y]] of places.entries()) enc.copyTextureToTexture({ texture: sheet, origin: [k % SHEET * across, Math.floor(k / SHEET) * across, 0] }, { texture: P.planes[into]!, origin: [x, y, 0] }, [Math.min(across, v.width - x), Math.min(across, v.height - y), PICTURE_LAYERS]);
    j.tile += most; this.time(most); if (j.tile < count) return;
    j.tile = 0; j.held++; P.at = into; const s = this.shown;
    if (!j.of || s?.of !== j.of) {
      if (j.of && s) {
        const { width, height } = s.eye, { rows } = strip(s.eye); this.under = { was: s, since: performance.now() };
        for (let k = 0; k < COARSE && k * rows < height; k++) enc.copyTextureToTexture({ texture: s.texture, origin: [0, k * rows, 0] }, { texture: P.planes[into]!, origin: [k * width, v.height, 0] }, [width, Math.min(rows, height - k * rows), PICTURE_LAYERS]);
      }
      this.shown = { eye: v, texture: P.planes[into]!, of: j.of };
    }
    if (!j.of) { P.eye = v; P.run = (P.run ?? 0) + 1; this.moves++; this.job = null; }
  }
  /** Pictures of moving views so far. */
  private moves = 0;
  private rest = 1e3;
  /** From the frame's work being sent to its end. */
  private time(sent: number): void {
    if (this.timing) return; this.timing = true;
    queueMicrotask(() => { const from = performance.now(); void this.device.queue.onSubmittedWorkDone().then(() => { const ms = performance.now() - from; this.rest = restOf(this.rest, sent, ms); this.tiles = nextTiles(sent, ms - this.rest); }, () => {}).finally(() => { this.timing = false; }); });
  }
  destroy(): void {
    this.gone = true; this.worker?.terminate(); for (const w of this.waits.values()) w.lost(Error('the scene has gone')); this.waits.clear();
    for (const b of [this.sky, this.way, this.air, this.lumps, ...this.block?.words ?? [], this.block?.wide, this.block?.spans, this.block?.toward, ...this.pictures]) b?.destroy(); this.block?.dome?.destroy(); this.towers?.destroy(); this.light?.destroy(); for (const t of [...this.plates, this.sheet]) t?.destroy();
  }
}
