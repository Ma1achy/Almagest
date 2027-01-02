import type { Vector3 } from '../../../../core/math/vec';
import { add, scale } from '../../../../core/math/vec';
import { heard } from '../../../../core/workers/spawn';
import unsound from '../../shaders/unsound.wgsl?raw';
import { FlatTime } from '../../debug-picture/time.gpu';
import { compiled, computePipeline } from '../../gpu/pipelines.gpu';
import { drawsByProcessor } from '../../gpu/processor';
import type { PackedMatter } from '../../picture/pack';
import { composeUniformWords, RADIANCE_PIXEL_BYTES } from '../../picture/pack';
import radiance from '../../picture/radiance.wgsl?raw';
import { composeCode } from '../../picture/shader-code';
import { vec4sOf, type VolumeStore } from '../../picture/volume-store';
import { CUSTOM_VOLUME_WORK, LIGHT_ROUNDS, MAX_COMPOSE_WORK_PER_DISPATCH, SPACE_PIXEL_BYTES, TileBatch, UNIFORM_ALIGN_BYTES, type SentTiles } from '../../picture/work-bounds';
import { GALAXY_HOOK } from '../galaxies/part';
import { EDGE_TEXELS, levelFor, SLOT_TEXELS, tilesInView, type SkyTile, type SkyView } from './faces';
import { skyGrid } from './grid';
import { KEPT_SKY_HOOK, keptSkyPart } from './part';
import keep from './shaders/keep.wgsl?raw';
import texel from './shaders/texel.wgsl?raw';
import { LIST_PX, LISTS, READ_DUST, tileFrame, tileList, tileViews, VIEW_FLOATS } from './tile-picture';
import { COARSE_SLOTS, COARSEST_LEVEL, KeptTiles, levelWithin, ROWS_A_TILE, wayHeld, type SkyWanted } from './tiles';
import { gridRoom, SKY_FINER, SKY_FROM_M, SKY_GRID, SKY_MORE, SKY_TILES } from './volume';

// source: work-bounds.ts, as many rays in a dispatch as the picture sends through its galaxies
const LISTS_AT_ONCE = Math.max(1, Math.floor(MAX_COMPOSE_WORK_PER_DISPATCH / CUSTOM_VOLUME_WORK / (LIST_PX * LIST_PX)));
// source: ESTIMATE from work-bounds.ts CUSTOM_VOLUME_WORK, about 10 ms on an M3, where the device has no clocks to tell
const RAYS_UNTIMED = 1024, LIST_RAYS = LIST_PX * LIST_PX;
const PIECES_A_FRAME = 64, TILES_A_FRAME = 16, CLOCKS = 3;
// source: OURS, a tile that is made anew takes the place of a calm one, so it comes with more than one round
const ROUNDS_ANEW = 8;
const PASSES_IN_S = 0.25, TOLD_EVERY_S = 0.25, KEEP_BYTES = 32;
// source: pack.ts packCustomVolume, rows of a volume
const ROWS_A_VOLUME = 5;
const GROUPS = Math.ceil(SLOT_TEXELS / 8);

interface Work { readonly tile: SkyTile; readonly slot?: number; readonly from: number; readonly to: number; readonly eye: Vector3; readonly light: string; readonly key: string; seat?: number; round: number; list: number }
interface Held { readonly uniform: GPUBuffer; readonly about: GPUBuffer; readonly list: GPUBuffer; readonly rays: GPUBuffer; readonly spaces: GPUBuffer; readonly hits: GPUBuffer; readonly apart: GPUBuffer; readonly views: readonly GPUBuffer[] }
interface Told { readonly back: GPUBuffer; busy: boolean }

export interface SkyFrame {
  readonly matter: PackedMatter;
  readonly views: Float32Array;
  readonly focalPx: number;
  readonly width: number;
  readonly height: number;
  readonly volumes: VolumeStore;
  readonly buffer: GPUBuffer;
  readonly light: string;
  readonly nowS: number;
  // source: OURS, what is made while the table of the volumes is copied into another would be lost with the old one
  readonly makes: boolean;
  // source: OURS, until each pixel has had its first ray the chip is the near world's, and the sky makes only its coarsest tiles
  readonly whole: boolean;
}

export class SkyKeeper {
  // source: OURS, what the picture is told of: it grows when the kept sky looks different
  turn = 0;
  shows = false;
  covered = false;
  // source: OURS, `coveredMs` from the first wish for a sky until each direction of the view has a tile, `finestMs` until each has its finest, `longestMs` the longest time from one picture of the page to the next while tiles are missing, the pauses of a tool in it
  readonly stats = { tiles: 0, seen: 0, missing: 0, rays: 0, level: 0, coveredMs: 0, finestMs: 0, longestMs: 0 };
  private readonly tiles: KeptTiles;
  private readonly grid: Float32Array<ArrayBuffer>;
  private beganS?: number;
  private lastS?: number;
  private pipes?: { readonly sky: GPUComputePipeline; readonly open: GPUComputePipeline; readonly keep: GPUComputePipeline };
  private opening = false;
  private readonly keepLayout: GPUBindGroupLayout;
  private held?: Held;
  private readonly told: readonly Told[];
  private readonly clocks: readonly FlatTime[];
  private readonly batch: TileBatch;
  private ask?: SkyWanted;
  private key = '';
  private whole = false;
  private light = '';
  private at = '';
  private rooms: readonly { readonly at: number; readonly tiles: number }[] = [{ at: -1, tiles: 0 }, { at: -1, tiles: 0 }];
  private changed = false;
  private toldS = -Infinity;
  private work?: Work;
  private ready = false;
  private read?: () => void;

  constructor(private readonly device: GPUDevice, private readonly composeLayout: GPUBindGroupLayout, private readonly wake: () => void, private readonly slots: number) {
    this.tiles = new KeptTiles(slots, PASSES_IN_S);
    this.tiles.dropFiner(0);
    this.grid = new Float32Array(4 * gridRoom(slots));
    const stamped = device.features?.has('timestamp-query') ?? false;
    this.batch = new TileBatch(stamped, drawsByProcessor(device.adapterInfo));
    this.batch.open('sky', true);
    this.clocks = Array.from({ length: stamped ? CLOCKS : 0 }, () => new FlatTime(device, {}));
    this.told = Array.from({ length: CLOCKS }, () => ({ back: device.createBuffer({ label: 'Sky tiles apart, read', size: UNIFORM_ALIGN_BYTES * TILES_A_FRAME, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), busy: false }));
    this.keepLayout = device.createBindGroupLayout({ label: 'Keep the sky', entries: (['uniform', 'storage', 'storage', 'storage'] as const).map((type, binding) =>
      ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type, hasDynamicOffset: binding === 0 || binding === 3 } })) });
  }

  // source: OURS, a picture that has come to rest sends nothing to the chip, so it goes on while a tile is owed
  get working(): boolean { return this.ready; }
  get complete(): boolean { return this.tiles.whole; }
  get pipeline(): GPUComputePipeline | undefined { return this.pipes?.sky; }
  drop(): void { this.tiles.drop(); this.shows = false; this.work = undefined; this.beganS = this.lastS = undefined; Object.assign(this.stats, { coveredMs: 0, finestMs: 0, longestMs: 0, tiles: 0 }); this.turn++; }

  // source: OURS, asked for once the first light is shown, so that it does not come later for the sake of a sky
  open(): void {
    if (this.opening) return;
    this.opening = true;
    const { device } = this, sky = device.createShaderModule({ label: 'Compose the kept sky', code: composeCode([keptSkyPart], 'deep') });
    const module = device.createShaderModule({ label: 'Keep the sky', code: [unsound, radiance, texel, keep].join('\n') }), layout = device.createPipelineLayout({ bindGroupLayouts: [this.keepLayout] });
    heard(compiled([
      computePipeline(device, 'Compose the kept sky', { label: 'Compose the kept sky', layout: device.createPipelineLayout({ bindGroupLayouts: [this.composeLayout] }), compute: { module: sky, entryPoint: 'composeTile' } }),
      computePipeline(device, 'Open a sky tile', { label: 'Open a sky tile', layout, compute: { module, entryPoint: 'skyOpen' } }),
      computePipeline(device, 'Keep a sky tile', { label: 'Keep a sky tile', layout, compute: { module, entryPoint: 'skyKeep' } }),
    ]).then(made => {
      if (made.ok) this.pipes = { sky: made.value[0]!, open: made.value[1]!, keep: made.value[2]! };
      this.wake();
    }), 'Could not open what keeps the sky');
  }

  // source: compose.wgsl PictureView, the axes and the eye of the picture in the space of the galaxy
  private viewIn({ views, focalPx, width, height }: SkyFrame, frame: number): { readonly view: SkyView; readonly eye: Vector3 } {
    const at = VIEW_FLOATS * frame, three = (from: number): Vector3 => [views[at + from]!, views[at + from + 1]!, views[at + from + 2]!], back = three(16);
    return { view: { right: three(8), down: three(12), forward: scale(back, -1), focalPx, width, height }, eye: add(add(three(0), three(4)), scale(back, views[at + 19]!)) };
  }

  private seat(keys: readonly string[], volumes: VolumeStore): void {
    const rooms = [SKY_FINER, SKY_MORE].map(key => keys.includes(key) ? { at: volumes.standing(key), tiles: Math.floor(vec4sOf(volumes.block(key)!) / ROWS_A_TILE) } : { at: -1, tiles: 0 });
    const same = (i: number) => rooms[i]!.at === this.rooms[i]!.at && rooms[i]!.tiles === this.rooms[i]!.tiles;
    if (same(0) && same(1)) return;
    if (same(0) && !this.rooms[1]!.tiles) this.tiles.moreFiner(rooms[1]!.tiles);
    else {
      this.tiles.dropFiner(rooms[0]!.tiles + rooms[1]!.tiles);
      this.work = undefined;
    }
    this.rooms = rooms;
    this.turn++;
  }

  private rowOf(slot: number, tilesAt: number): number {
    const [finer, more] = this.rooms, from = slot - COARSE_SLOTS;
    if (from < 0) return tilesAt + slot * ROWS_A_TILE;
    return from < finer!.tiles ? finer!.at + from * ROWS_A_TILE : more!.at + (from - finer!.tiles) * ROWS_A_TILE;
  }

  // source: OURS, called once a frame before the picture is laid out; what it writes holds for the passes of this frame
  plan(frame: SkyFrame): void {
    // source: WebGPU, a buffer is mapped only after the commands that write it have been handed in
    this.read?.();
    this.read = undefined;
    this.ready = false;
    const { matter, volumes, buffer, focalPx, light, nowS, makes, whole } = frame, own = matter.customBlocks.find(({ hookId }) => hookId === KEPT_SKY_HOOK);
    if (!own) { if (this.shows || this.tiles.count) this.drop(); return; }
    if (!this.pipes) return;
    const gridAt = volumes.standing(SKY_GRID), tilesAt = volumes.standing(SKY_TILES), at = gridAt + '/' + tilesAt, unitM = this.unitOf(matter);
    if (at !== this.at) { this.drop(); this.at = at; }
    this.seat(own.keys, volumes);
    if (light !== this.light) { this.tiles.renew(); this.light = light; }
    const { view, eye } = this.viewIn(frame, own.frame), count = (level: number) => tilesInView(view, level).seen.length;
    const level = Math.max(COARSEST_LEVEL, levelWithin(count, levelFor(view), this.tiles.room)), { seen, round } = tilesInView(view, level);
    const held = wayHeld(SKY_FROM_M / unitM, focalPx), ask = { seen, round, level, eye, held };
    this.tiles.touch(seen);
    const key = this.keyOf(frame);
    if (this.work && (this.work.key !== key || this.work.light !== light)) this.work = undefined;
    this.ask = ask;
    this.key = key;
    this.whole = whole;
    const marches = makes && this.galaxies(matter).length > 0;
    if (marches) this.work ??= this.next();
    this.ready = marches && !!this.work;
    const missing = this.tiles.wanted({ ...ask, round: [] }, Infinity).filter(tile => !this.tiles.get(tile)).length;
    this.shows = true;
    this.covered = this.tiles.covers(seen);
    const passing = this.tiles.passing(nowS);
    if (this.changed && nowS - this.toldS >= TOLD_EVERY_S) { this.turn++; this.toldS = nowS; this.changed = passing; }
    if (this.work || this.changed) this.wake();
    this.time(nowS, missing);
    const grid = skyGrid(this.tiles, view, seen, level, eye, nowS, this.grid);
    if (!grid) { this.shows = false; return; }
    this.device.queue.writeBuffer(buffer, 16 * gridAt, grid.rows as Float32Array<ArrayBuffer>);
    Object.assign(this.stats, { tiles: this.tiles.count, seen: seen.length, missing, level });
  }

  private time(nowS: number, missing: number): void {
    const { stats } = this, began = this.beganS ??= nowS, ms = 1000 * (nowS - began);
    if (missing && this.lastS !== undefined) stats.longestMs = Math.max(stats.longestMs, 1000 * (nowS - this.lastS));
    this.lastS = nowS;
    if (this.covered) stats.coveredMs ||= ms;
    if (this.covered && !missing) stats.finestMs ||= ms;
  }

  get chipBytes(): number {
    const { held, told } = this, own = held ? [...Object.values({ ...held, views: undefined }).flatMap(one => one ?? []), ...held.views] : [];
    return this.at ? 16 * (gridRoom(this.slots) + this.tiles.room * ROWS_A_TILE) + [...own, ...told.map(({ back }) => back)].reduce((sum, { size }) => sum + size, 0) : 0;
  }
  get pageBytes(): number { return this.grid.byteLength; }

  // source: OURS, a tile that is half made is begun again where it would march other maps or look from other frames. Where a volume lies and how bright it is, is read anew for each dispatch, and changes in every picture while a galaxy comes
  private keyOf({ matter, views }: SkyFrame): string {
    return [views.length, ...matter.customBlocks.flatMap(({ hookId, frame, keys }) => hookId === GALAXY_HOOK || hookId === KEPT_SKY_HOOK ? [frame, keys[0]] : [])].join();
  }

  private next(): Work | undefined {
    const { light, tiles, ask, key } = this;
    if (!ask) return undefined;
    const [tile] = tiles.wanted(ask, 1).filter(({ level }) => this.whole || level === COARSEST_LEVEL), common = { eye: ask.eye, light, key, list: 0 };
    if (tile) return { ...common, tile, from: 0, to: tiles.get(tile) ? ROUNDS_ANEW : 1, round: 0 };
    if (!this.whole) return undefined;
    const [calm] = tiles.calmer(ask.seen, LIGHT_ROUNDS, 1);
    return calm && { ...common, tile: calm.tile, slot: calm.slot, eye: calm.eye, from: calm.rounds, to: calm.rounds + 1, round: calm.rounds };
  }

  private unitOf({ primitives, customFirst, customBlocks }: PackedMatter): number {
    return primitives[4 * (customFirst + ROWS_A_VOLUME * customBlocks.findIndex(({ hookId }) => hookId === KEPT_SKY_HOOK)) + 4]!;
  }

  private galaxies({ customFirst, customBlocks }: PackedMatter): readonly number[] {
    return customBlocks.flatMap(({ hookId }, i) => hookId === GALAXY_HOOK ? [customFirst + ROWS_A_VOLUME * i] : []);
  }

  private room(viewBytes: number, listBytes: number): Held {
    const { device, held } = this;
    if (held && held.views[0]!.size >= viewBytes && held.list.size >= listBytes) return held;
    this.release();
    const buffer = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage }), uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    return this.held = {
      uniform: buffer('Sky tile march', UNIFORM_ALIGN_BYTES * PIECES_A_FRAME, uniform), about: buffer('Sky tile', 2 * TILES_A_FRAME * UNIFORM_ALIGN_BYTES, uniform), list: buffer('Sky tile list', listBytes, storage),
      rays: buffer('Sky tile rays', ROWS_A_TILE * RADIANCE_PIXEL_BYTES, storage), spaces: buffer('Sky tile spaces', SPACE_PIXEL_BYTES, storage), hits: buffer('Sky tile hits', 80, storage),
      apart: buffer('Sky tiles apart', UNIFORM_ALIGN_BYTES * TILES_A_FRAME, storage | GPUBufferUsage.COPY_SRC), views: Array.from({ length: TILES_A_FRAME }, () => buffer('Sky tile views', viewBytes, storage)),
    };
  }

  encode(encoder: GPUCommandEncoder, { matter, views, volumes, buffer, nowS }: SkyFrame, march: GPUComputePipeline, prims: GPUBuffer, skies: GPUBuffer): void {
    const { pipes, device } = this;
    if (!this.ready || !pipes) return;
    this.ready = false;
    const list = tileList(this.galaxies(matter)), own = matter.customBlocks.find(({ hookId }) => hookId === KEPT_SKY_HOOK)!;
    const had = this.held, held = this.room(views.byteLength, list.words.byteLength), tilesAt = volumes.standing(SKY_TILES), { queue } = device;
    if (had !== held && this.work && this.work.seat !== undefined) { this.work = undefined; return; }
    const clock = this.clocks.find(({ available }) => available), told = this.told.find(({ busy }) => !busy), seats = new Set(this.work?.seat === undefined ? [] : [this.work.seat]);
    this.batch.comes({ fineness: 0, tiles: LISTS, stands: true });
    const run: SentTiles = this.batch.next(0, TILES_A_FRAME * LISTS, LIST_RAYS, RAYS_UNTIMED), most = clock ? Math.max(1, ...run.passes.map(({ count }) => count)) : LISTS_AT_ONCE;
    let left = run.count, pieces = 0, abouts = 0;
    const finished: SkyTile[] = [];
    const about = (slot: number, { from }: Work) => {
      const words = new Uint32Array([this.rowOf(slot, tilesAt), 0, SLOT_TEXELS, EDGE_TEXELS, from, 0, 0, 0]);
      new Float32Array(words.buffer)[1] = this.unitOf(matter);
      queue.writeBuffer(held.about, UNIFORM_ALIGN_BYTES * abouts, words);
      return UNIFORM_ALIGN_BYTES * abouts++;
    };
    const bound = (layout: GPUBindGroupLayout, resources: readonly GPUBufferBinding[]) => device.createBindGroup({ label: 'Keep the sky', layout, entries: resources.map((resource, binding) => ({ binding, resource })) });
    const keeps = bound(this.keepLayout, [{ buffer: held.about, size: KEEP_BYTES }, { buffer: held.rays }, { buffer }, { buffer: held.apart, size: 8 }]);
    const marches = held.views.map(seat => bound(this.composeLayout, [{ buffer: held.uniform, size: UNIFORM_ALIGN_BYTES }, ...[seat, held.list, prims, held.spaces, held.hits, held.rays, buffer, skies].map(one => ({ buffer: one }))]));
    const pass = (pipeline: GPUComputePipeline, group: GPUBindGroup, offsets: readonly number[], x: number, y: number, timestampWrites?: GPUComputePassTimestampWrites) => {
      const one = encoder.beginComputePass({ label: 'Keep the sky', timestampWrites });
      one.setPipeline(pipeline);
      one.setBindGroup(0, group, offsets);
      one.dispatchWorkgroups(x, y);
      one.end();
    };
    queue.writeBuffer(held.list, 0, list.words);
    encoder.clearBuffer(held.apart);
    clock?.begin(PIECES_A_FRAME);
    while (left > 0 && pieces < PIECES_A_FRAME && finished.length < TILES_A_FRAME) {
      const work = this.work ??= this.next();
      if (!work) break;
      if (work.seat === undefined) {
        const seat = held.views.findIndex((_, i) => !seats.has(i));
        if (seat < 0) break;
        seats.add(work.seat = seat);
        queue.writeBuffer(held.views[seat]!, 0, tileViews(views, own.frame, work.tile));
        pass(pipes.open, keeps, [about(work.slot ?? 0, work), 0], GROUPS, GROUPS);
      }
      const frame = tileFrame(work.tile, list);
      while (left > 0 && pieces < PIECES_A_FRAME && work.round < work.to) {
        const count = Math.min(most, left, LISTS - work.list);
        queue.writeBuffer(held.uniform, UNIFORM_ALIGN_BYTES * pieces, composeUniformWords(frame, work.list, count, 1, 0, 'all', work.round, READ_DUST));
        pass(march, marches[work.seat]!, [UNIFORM_ALIGN_BYTES * pieces], count, 1, clock?.forPass(pieces));
        pieces++;
        left -= count;
        work.list += count;
        if (work.list === LISTS) { work.list = 0; work.round++; }
      }
      if (work.round < work.to) break;
      this.work = undefined;
      const slot = this.tiles.slotFor(work.tile);
      if (slot === undefined) break;
      pass(pipes.keep, keeps, [about(slot, work), UNIFORM_ALIGN_BYTES * finished.length], GROUPS, GROUPS);
      this.tiles.put(work.tile, slot, work.eye, nowS, this.tiles.get(work.tile)?.apart, work.to);
      finished.push(work.tile);
      this.changed = true;
    }
    const rays = (run.count - left) * LIST_RAYS, reads: (() => void)[] = [];
    this.stats.rays += rays;
    if (clock && pieces) {
      clock.resolve(encoder);
      reads.push(() => clock.measure(0, () => this.batch.told({ ...run, count: run.count - left, rays }, clock.eachMs.slice(0, pieces))));
    }
    if (told && finished.length) {
      told.busy = true;
      encoder.copyBufferToBuffer(held.apart, 0, told.back, 0, told.back.size);
      reads.push(() => heard(told.back.mapAsync(GPUMapMode.READ).then(() => {
        const words = new Uint32Array(told.back.getMappedRange());
        finished.forEach((tile, i) => {
          const [sum = 0, count = 0] = words.subarray(UNIFORM_ALIGN_BYTES / 4 * i), here = this.tiles.get(tile);
          if (here && count > 0) here.apart = sum / 65536 / count;
        });
        told.back.unmap();
        told.busy = false;
      }), 'Could not read how smooth the sky tiles are'));
    }
    this.read = () => reads.forEach(read => read());
  }

  private release(): void {
    if (!this.held) return;
    const { views, ...rest } = this.held;
    [...views, ...Object.values(rest)].forEach(one => one.destroy());
    this.held = undefined;
  }

  destroy(): void {
    this.release();
    for (const { back } of this.told) back.destroy();
    for (const clock of this.clocks) clock.destroy();
  }
}
