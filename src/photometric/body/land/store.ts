/** The grounds of all spheres on the graphics card: one store of pages, made by workers, and what turns substances into light. Layouts: body/land.wgsl. */
import { Table } from '../../../engine/table';
import { SOURCE_FLOATS, SourceRows } from '../frame';
import { retire } from '../../gpu/retired';
import { takeTurn, turnFree } from '../../gpu/turns';
import { noteFault, spawn } from '../../../core/spawn';
import { PC_PER_KM, convert, convertVector } from '../../../core/frames';
import { cameraFocalPx, cameraPlace, type CameraState, type FlightFrames } from '../../../core/camera';
import { viewAxes, type Bands, type BodyFrame } from '../frame';
import { radiance } from '../planck';
import { AU_M, type BodyScene, type Sphere } from '../scene';
import type { V3 } from '../light';
import { glowMap, shadeS, type Day } from '../warm';
import { TEXEL_PX, fitted, patchOf, type GroundView } from './ask';
import { GroundPatches } from './patches';
import { boundsKm, choose, onward, type Heights, type Read } from './choose';
import { DEEPEST, STORE, faceOf, finestLevel, texelM } from './cube';
import { COLUMNS, LOOSE, ROCK, ROWS, STEFAN, groundHeatSteps, sendsOf, type Soil } from './heat';
import { Kept } from '../kept';
import { unit } from './noise';
import { shareOf, type Page } from './page';
import { livingHeat } from '../living/heat';
import { mapNote, waitsForMap } from '../living/relief';
import { PAINTED, PAINT_UM, paintIn } from './placed';
import { DROWNED_KM, wetGround } from '../living/record';
import { BOTTOM_M, TOP_M, listOf, type Land } from './relief';
import { brightOf, geologyOf, lawOf, siteOf } from './made';
import { holdPage } from './held';
import { SUBSTANCES, groundSent, reflectance, sentBack, type Substance } from './spectra';
import { BALLS, PageTable, type PageName } from './table';
import type { PageJob } from './worker';

/** Pages a side of an atlas layer, and the most layers: 66 MB each. It begins with one and grows when the views at hand want more pages than fit. */
const SIDE = 30, PER_LAYER = SIDE * SIDE, LAYERS = 4, GLOWS = 64, COLDEST = 20, HOTTEST = 4000;
/** Seconds looked ahead: LOOK times what a page takes to come, within these bounds. */
const LOOK = 2, SOONEST = 0.5, FARTHEST = 3;
/** Slots kept empty ahead of need, pages put on the graphics card a frame, and pages a worker is given before it answers. */
const SPARE = 0.08, TAKE_IN = 12, AHEAD = 2;
/** Share of the rest that one picture may read: what it will read next has the others. */
const NOW = 0.7;
/** How fast the width of texels may change in flight, a second (the logarithm's), and the share of late pages at which it widens. */
const PACE = 1.5, LATE = 0.01, SLOWEST = 16, WIDER = 3;
/** Times a page is asked for that fails. After that the coarser one stands for good. */
const TRIES = 3;
const TURN_MS = 1000;
const SUNS = 8, SOILS = 8;
/** Struct Soil of body/land.wgsl. */
export const SoilRows = new Table('SOIL', { sent: ['r', 'g', 'b', 'inertia'], takes: SUNS / 4 } as const);
/** Struct Lands: what all grounds share; a LandBody for each follows on it. */
export const LandsRows = new Table('LANDS', { head: ['now', 'mask:u32'], /** Of painted pages (placed.ts): what each colour gives to the bands. */ paint: 3 } as const);
/** Struct LandBody. */
export const LandBodyRows = new Table('LAND', {
  axes: 3, pole: ['x', 'y', 'z', 'radius'], noon: ['x', 'y', 'z', 'top'], measure: ['bottom', 'pixel', 'levels:u32', 'shade'], under: ['x', 'y', 'z', 'above'], /** `surge`, `width`: the old light law of a made world (land/made.ts), 0: today's; `hot`: K at the middle of its lit side, where its own melt glows. */ texel: ['px', 'surge', 'width', 'hot'],
  watts: SUNS, on: 3, cells: 3 * (DEEPEST + 1), /** Its own list of soils. */ soils: SOILS * SoilRows.rows, heat: ROWS * COLUMNS * SOILS / 4, glow: SOILS * GLOWS,
} as const);
/** Struct Head: a page's. */
export const HeadRows = new Table('HEAD', { page: ['mid', 'names:u32', 'high', 'steep'], rest: 2, name: ['name:u32', 'i:u32', 'j:u32', 'since'] } as const);
const SHARED = 4 * LandsRows.rows, HEAT_AT = LandBodyRows.float('heat'), GLOW_AT = LandBodyRows.float('glow'), BODY = 4 * LandBodyRows.rows, HEAD_FLOATS = 4 * HeadRows.rows;
const HIGH = HeadRows.float('page', 'high'), STEEP = HeadRows.float('page', 'steep'), SINCE = HeadRows.float('name', 'since');
/** The shade that dims a made world's soils (made.ts) is no substance of its own: it warms as the ground it lies in. */
const warmAs = (name: Substance, list: readonly Substance[]): Substance => name === 'shade' ? list[0]! : name;
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
const TILES = ['height', 'share', 'state', 'cover'] as const;
const text = (n: PageName) => `${n.ball}/${n.face}/${n.level}/${n.i}/${n.j}`;

/** Makes a page away from the frame and says so when it is done. */
export interface PageMaker { ask(job: PageJob, done: (page: Page, ms: number) => void, failed: (why: string) => void): void; stop(): void }
function workerMaker(): PageMaker {
  const waits = new Map<number, { done: (page: Page, ms: number) => void; failed: (why: string) => void }>();
  let last = 0, worker: Worker | undefined, told: string[] = [];
  // One that is gone gives back all it was asked for; the next asking starts another.
  const lose = (why: string) => { worker?.terminate(); worker = undefined; told = []; const all = [...waits.values()]; waits.clear(); for (const w of all) w.failed(why); };
  const start = () => {
    const w = spawn('ground', () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), lose);
    w.onmessage = ({ data }: MessageEvent<{ id: number; page: Page; ms: number } | { id: number; error: string }>) => {
      const wait = waits.get(data.id); waits.delete(data.id);
      if ('error' in data) wait?.failed(data.error); else wait?.done(data.page, data.ms);
    };
    return w;
  };
  return { ask: (job, done, failed) => { waits.set(++last, { done, failed }); try {
    const w = worker ??= start(), note = mapNote(job.land, job.radiusM);
    // A living planet's map was made once, by its own worker. One of ground keeps the last two, as here.
    if (note && note.map !== told.at(-1)) { if (!told.includes(note.map)) w.postMessage(note); told = [...told.filter(x => x !== note.map), note.map].slice(-2); }
    w.postMessage({ id: last, job });
  } catch (e) { lose(String(e)); } }, stop: () => worker?.terminate() };
}
export interface LandOptions {
  /** Layers of the store, 900 pages and 66 MB each. With fewer, texels are wider where a picture reads more than fits. */
  layers?: number;
  /** Makes the pages here and now, without workers: for tests. */
  make?: (job: PageJob) => Page;
  /** Another way to make pages, and how many at once: for tests. */
  maker?: () => PageMaker; makers?: number;
}

/** One sphere's ground. `row` names it in the table and among the shader's bodies for as long as it is in the scene. */
/** Texels of the page that says what colour the ground about a thing has, m. */
const ABOUT_TEXEL_M = 0.8;
/** Shares of the soils on a page, from 64 of its texels. */
function mixOf(page: Page): Float32Array {
  const o = new Float32Array(SOILS), n = STORE / 8;
  for (let a = 0; a < 64; a++) {
    const k = Math.floor((a >> 3) * n + n / 2) * STORE + Math.floor((a & 7) * n + n / 2);
    if (page.names[0] === PAINTED) { for (let c = 0; c < 3; c++) o[c]! += (page.share[4 * k + c]! / 255) ** 2 / 64; continue; }
    let rest = 1; page.names.forEach((q, c) => { const v = shareOf(page, k, c); o[q]! += v / 64; rest -= v; });
    page.rest.forEach((v, q) => { o[q]! += Math.max(rest, 0) * v / 64; });
  }
  return o;
}
interface Ground {
  sphere: Sphere; key: string; row: number; faces: number; sum: Float64Array;
  /** Of level ground, K: a value for every place and soil. */
  heat: Float32Array | null; heatKey: string; glowKey: string; f32: Float32Array<ArrayBuffer>;
  /** Where it was looked at from in the frame before. */
  before: GroundView | null;
  /** The eye from its middle, a unit vector, and over the sphere, m. */
  eye?: { n: V3; highM: number };
}

/**
 * Where a place N on the unit sphere lies on the three pairs of faces and on every level's pages, in double precision. The shader adds a place's
 * way from N to it, so a texel of a centimetre is as exact as one of ten kilometres. `into`: three vec4f (N's face coordinates, its part along the
 * axis without sign, that sign; no use, and 0, where N is far to the side), then for level and axis the page's number (two i32) and the rest (two f32).
 */
export function cellsOf(n: V3, into: Float32Array): void {
  const words = new Int32Array(into.buffer, into.byteOffset, into.length);
  for (let a = 0; a < 3; a++) {
    const front = Math.abs(n[a]!), use = front > 0.25, u = [n[(a + 1) % 3]! / front, n[(a + 2) % 3]! / front] as const;
    into.set(use ? [u[0], u[1], front, Math.sign(n[a]!)] : [0, 0, 0, 0], 4 * a);
    for (let l = 0; l <= DEEPEST; l++) for (let k = 0; k < 2; k++) {
      const g = use ? (u[k]! + 1) * 2 ** l / 2 : 0, whole = Math.floor(g), o = 12 + 4 * (3 * l + a) + k;
      words[o] = whole; into[o + 2] = g - whole;
    }
  }
}

export class LandStore {
  /** Pages made, their milliseconds in a worker, the longest wait from asking to showing, ms; pages read by the last picture, and at which width of texels. */
  readonly made = { pages: 0, workMs: 0, longestMs: 0, read: 0, held: 0, deepest: 0, texelPx: TEXEL_PX,
    /** Of the last picture: pages it read that were not all there, and by how many levels the ground was too coarse at worst. */
    late: 0, coarser: 0 };
  private patches?: GroundPatches;
  get patchesByLevel() { return this.patches?.levels; }
  get failedPages() { return this.failed.size; }
  get pendingPages(): number { return this.queue.length + this.given + this.early.length; }
  /** In flight, how much wider texels are than fits the store, so that the makers keep up: an even, slowly changing width in place of late patches. */
  private hurry = 1; private fits = TEXEL_PX; /** `fits` was counted and has room; and it is the narrowest that does. */ private narrower = false; private found = false;
  data!: GPUBuffer; readonly heads: GPUBuffer; readonly sampler: GPUSampler;
  readonly tiles: Record<typeof TILES[number], GPUTexture>;
  readonly table: PageTable;
  /** Changes when `data` is another buffer. */
  version = 0;
  /** Pages taken in since the start: what was worked out from the ground (sunview.ts) is worked out again when it changes. */
  count = 0;
  /** Pages kept besides what the picture reads: for tests. */
  keep: readonly PageName[] = [];
  private grounds: Ground[] = [];
  private readonly shared = new Float32Array(SHARED);
  /** Of each page and all finer ones made on it, km: lowest and highest ground, steepest slope. */
  private readonly low: Float32Array; private readonly high: Float32Array; private readonly steep: Float32Array;
  /** Of each page: its middle (unit vector) and how far its corners are, km. */
  /** Of each page, the shares of its soils, or its three colours (paint.ts): a mean over some of its texels. */
  private readonly mix: Float32Array;
  private readonly mid: Float64Array; private readonly reach: Float64Array;
  private readonly head: Float32Array<ArrayBuffer>; private readonly bits: Uint32Array;
  private readonly makers: { maker: PageMaker; given: number }[] = [];
  private queue: PageName[] = [];
  /** Asked for: when. Made and not yet in the store. */
  private readonly asked = new Set<string>(); private given = 0;
  /** How often a page failed. */
  private readonly failed = new Map<string, number>();
  /** It, or a coarser one that it stands on, has failed too often. */
  private hopeless(name: PageName): boolean {
    if (this.failed.size) for (let n = name; ; n = { ...n, level: n.level - 1, i: n.i >> 1, j: n.j >> 1 }) { if (this.failed.get(text(n))! >= TRIES) return true; if (!n.level) break; }
    return false;
  }
  /** Seconds from asking to having, lately. */
  private wait = 0.25;
  private early: { name: PageName; page: Page }[] = [];
  private picture = 0; private viewKey = ''; private stood = ''; private changed = true; private moving = false; private texelPx = TEXEL_PX;

  constructor(private readonly device: GPUDevice, spheres: readonly Sphere[], private readonly onPage: () => void,
    private readonly options: LandOptions = {}) {
    const layers = Math.min(Math.max(Math.round(options.layers ?? LAYERS), 1), LAYERS);
    const any = spheres.length > 0, side = any ? SIDE * STORE : 1, room = any ? layers * PER_LAYER : 1;
    this.tiles = Object.fromEntries(TILES.map(t => [t, this.texture(t, side, 1)])) as Record<(typeof TILES)[number], GPUTexture>;
    this.table = new PageTable(room, Math.min(room, PER_LAYER));
    this.low = new Float32Array(room); this.high = new Float32Array(room); this.steep = new Float32Array(room);
    this.mix = new Float32Array(SOILS * room); this.mid = new Float64Array(3 * room); this.reach = new Float64Array(room);
    this.heights = { low: this.low, high: this.high, mid: this.mid, reach: this.reach };
    this.head = new Float32Array(room * HEAD_FLOATS); this.bits = new Uint32Array(this.head.buffer);
    // The table first, then the heads, in one buffer: the trace has no binding to spare.
    this.heads = device.createBuffer({ label: 'ground pages', size: this.table.entries.byteLength + this.head.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.scene(spheres);
  }
  private texture(tile: (typeof TILES)[number], side: number, layers: number): GPUTexture {
    return this.device.createTexture({ label: `ground ${tile}`, format: tile === 'height' ? 'rg16float' : 'rgba8unorm', size: [side, side, layers],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
  }
  /** Room for so many wanted pages, with a tenth to spare. One texture after the other, so that no more than one is held twice, and not while another maker holds something twice: then the coarser pages stay until it is this one's turn. Before a frame is recorded. */
  private makeRoom(wanted: number): void {
    const { table, device } = this, layers = Math.min(Math.ceil(wanted / 0.9 / PER_LAYER), table.capacity / PER_LAYER);
    if (layers * PER_LAYER <= table.limit) { this.giveTurn(); return; }
    if (!this.turn && !turnFree(device)) { this.askTurn(); this.changed = true; return; }
    for (const t of TILES) {
      const old = this.tiles[t], next = this.texture(t, old.width, layers), enc = device.createCommandEncoder({ label: 'ground' });
      enc.copyTextureToTexture({ texture: old }, { texture: next }, [old.width, old.height, old.depthOrArrayLayers]);
      device.queue.submit([enc.finish()]);
      this.tiles[t] = next; old.destroy();
    }
    table.grow(layers * PER_LAYER);
    this.version++;
    this.giveTurn();
  }
  /** Its turn to hold something twice (gpu/turns.ts), from when it comes until the next picture has used it; without a picture it goes back after `TURN_MS`. */
  private turn: (() => void) | null = null; private asksTurn = false; private gone = false; private turnEnds: ReturnType<typeof setTimeout> | undefined;
  private askTurn(): void {
    if (this.asksTurn) return;
    this.asksTurn = true;
    void takeTurn(this.device).then(give => {
      this.asksTurn = false;
      if (this.gone) { give(); return; }
      this.turn = give; this.turnEnds = setTimeout(() => this.giveTurn(), TURN_MS); this.changed = true; this.onPage();
    });
  }
  private giveTurn(): void { clearTimeout(this.turnEnds); this.turn?.(); this.turn = null; }
  /** Bytes on the graphics card. */
  get bytes(): number { return Object.values(this.tiles).reduce((a, t) => a + t.width * t.height * t.depthOrArrayLayers * 4, this.heads.size + this.data.size); }

  /** The spheres that have ground now. What stays keeps its pages. */
  scene(spheres: readonly Sphere[]): void {
    if (spheres.length > BALLS) throw new RangeError(`At most ${BALLS} spheres with ground`);
    const keyOf = (s: Sphere) => JSON.stringify([s.id, s.radiusM, s.land]), keys = spheres.map(keyOf);
    for (const g of this.grounds) if (!keys.includes(g.key)) this.table.dropBall(g.row);
    this.grounds = this.grounds.filter(g => keys.includes(g.key));
    spheres.forEach((sphere, n) => {
      const old = this.grounds.find(g => g.key === keys[n]);
      if (old) { old.sphere = sphere; return; }
      let row = 0;
      while (this.grounds.some(g => g.row === row)) row++;
      this.grounds.push({ sphere, key: keys[n]!, row, faces: 0, sum: new Float64Array(listOf(sphere.land!).length), heat: null, heatKey: '', glowKey: '', f32: new Float32Array(BODY), before: null });
    });
    // Asked for by a sphere that is gone, whose row another may have now.
    this.queue = []; this.early = []; this.asked.clear(); this.failed.clear();
    const rows = Math.max(1, ...this.grounds.map(g => g.row + 1)), size = 4 * (SHARED + rows * BODY);
    if (this.data?.size !== size) {
      retire(this.device, this.data);
      this.data = this.device.createBuffer({ label: 'ground data', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.version++;
      for (const g of this.grounds) g.heatKey = g.glowKey = '';
    }
    this.changed = true;
    this.tell();
  }
  private of(id: string): Ground | undefined { return this.grounds.find(g => g.sphere.id === id); }
  /** The shader's number for a sphere's ground, once its six faces are there; else undefined, and it is drawn as a plain sphere. */
  row(id: string): number | undefined { const g = this.of(id); return g && g.faces === 6 ? g.row : undefined; }

  /** Everything the last picture read is here, and nothing still comes or goes. */
  get ready() { return !this.grounds.length || !this.changed && !this.moving && !this.queue.length && !this.given && !this.early.length && this.grounds.every(g => g.faces === 6 || this.bare(g)); }
  /** One of its six faces cannot be made: it stays a plain sphere. */
  private bare(g: Ground): boolean { return [0, 1, 2, 3, 4, 5].some(face => this.hopeless({ ball: g.row, face, level: 0, i: 0, j: 0 })); }

  /** For tools that wait for a finished picture. */
  private tell(): void { Object.assign(globalThis, { __landReady: this.ready, __landMade: this.made }); }

  /** Which pages the picture reads, what is missing, and what has come: once a frame. `seconds` since the last; endless after a cut. */
  private follow(scene: BodyScene, camera: CameraState, frames: FlightFrames, seconds: number): void {
    const table = this.table, cut = seconds === Infinity, make = this.options.make;
    table.now += cut ? 1 : seconds;
    const views = this.grounds.map(g => {
      const ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${g.sphere.id}`)!.ground, k = ground.unitPc / PC_PER_KM;
      const view: GroundView = { eye: convert(cameraPlace(camera, frames), ground).offset.map(x => x * k) as V3, axes: viewAxes(camera, frames, ground) as [V3, V3, V3],
        focalPx: cameraFocalPx(camera), widthPx: camera.width, heightPx: camera.height }, before = g.before;
      g.before = view;
      if (cut || !before || !(seconds > 0)) return { g, views: [view] };
      const far = Math.min(Math.max(LOOK * this.wait, SOONEST), FARTHEST), under = g.sphere.radiusM / 1e3 + this.groundUnder(g, view.eye);
      return { g, views: [view, ...[0.25, 0.5, 1].map(x => onward(view, before, seconds, x * far, under))] };
    });
    // At rest the ground hangs on place and time alone, not on the way there.
    const now = JSON.stringify(views.map(v => v.views[0])), rest = cut || !!make || now === this.stood;
    this.stood = now;
    const key = JSON.stringify([views.map(v => v.views), this.keep.length, rest]) + this.texelPx;
    for (let turn = 0; ; turn++) {
      // With pages made here and now, all that a picture needs is made for it, a level a turn.
      const came = this.takeIn(make || cut ? Infinity : TAKE_IN);
      if (key !== this.viewKey || this.changed || came) this.ask(views, cut || make ? Infinity : seconds, rest);
      this.viewKey = key;
      if (!make || !this.queue.length && !this.changed || turn > 2 * DEEPEST) break;
      for (const name of this.queue.splice(0)) this.early.push({ name, page: make(this.job(name)!) });
    }
    if (cut) table.settle();
    this.moving = table.tend(this.picture, Math.ceil(SPARE * table.limit));
    this.send();
    this.next();
    Object.assign(this.made, { held: table.used, deepest: table.byLevel.reduce((a, n, l) => n ? l : a, 0), texelPx: this.texelPx });
    this.tell();
    // Something still comes in: another frame.
    if (this.moving || this.early.length || this.changed) this.onPage();
  }

  /** Highest ground of the finest page here under a place, km over the sphere. */
  private groundUnder(g: Ground, eye: V3): number {
    const { face, u, v } = faceOf(eye);
    let high = 0;
    for (let level = 0; level <= DEEPEST; level++) {
      const n = 2 ** level, s = this.table.find({ ball: g.row, face, level, i: Math.min(n - 1, Math.floor((u + 1) / 2 * n)), j: Math.min(n - 1, Math.floor((v + 1) / 2 * n)) });
      if (s < 0) break;
      high = this.high[s]!;
    }
    return high;
  }

  private ask(views: { g: Ground; views: GroundView[] }[], seconds: number, rest: boolean): void {
    const table = this.table, room = table.capacity - Math.ceil(SPARE * table.capacity), missing: Read[] = [];
    this.picture++;
    this.changed = false;
    const pace = Math.exp(PACE * seconds);
    if (rest) {
      this.hurry = 1; this.fits = this.widthAtRest(views, NOW * room, seconds === Infinity ? 2 + WIDER : 1);
      // After a cut at once; where the eye has come to rest at the same pace as in flight.
      this.texelPx = Math.min(Math.max(this.fits, this.texelPx / pace), this.texelPx * pace);
      if (this.texelPx !== this.fits) this.changed = true;
    }
    let read = 0, all = 0, late = 0, coarser = 0;
    this.patches?.clear();
    for (const name of this.keep) { const slot = table.find(name); if (slot < 0) missing.push({ name, slot, when: 0 }); else table.want(slot, this.picture); }
    // Its map is still being made: its pages are asked for when it is there, and until then the ball is drawn without ground.
    const known = this.options.make ? views : views.filter(v => !waitsForMap(v.g.sphere.land!, v.g.sphere.radiusM));
    if (known.length < views.length) this.changed = true;
    for (const [index, { g, views: seen }] of known.entries()) {
      const budget = room - all - 6 * (known.length - index - 1);
      const pages = choose(table, this.heightsOf(g), g.row, g.sphere.radiusM / 1e3, seen, this.texelPx, budget, finestLevel(g.sphere.radiusM));
      this.patches?.add(table, pages);
      for (const r of pages) {
        all++;
        if (r.slot >= 0) table.want(r.slot, this.picture);
        else if (this.hopeless(r.name)) continue;
        else missing.push(r);
        if (r.when) continue;
        read++;
        if (r.slot >= 0 && table.shown(r.slot) >= 1) continue;
        late++;
        let up = r.name, levels = 0;
        for (; up.level; levels++) { const s = table.find(up); if (s >= 0 && table.shown(s) >= 1) break; up = { ...up, level: up.level - 1, i: up.i >> 1, j: up.j >> 1 }; }
        coarser = Math.max(coarser, levels);
      }
    }
    this.patches?.write(table, this.bits, HeadRows.float('name'), HEAD_FLOATS);
    Object.assign(this.made, { read, late, coarser });
    this.makeRoom(all + this.keep.length);
    // More is read than fits, or there is room again: another width of texels, and one more picture.
    if (!rest) {
      this.narrower = this.found = false;
      const before = this.texelPx, short = missing.some(r => r.when === 0);
      // While texels are wider for the makers' sake, few are read, which says nothing of what fits. Counted from the width that was read, not from
      // the one aimed for: that would widen again every frame until the first has caught up.
      if (this.hurry < 1.01 || read > NOW * room) this.fits = fitted(before / this.hurry, read, NOW * room);
      this.hurry = late > LATE * read ? Math.min(this.hurry * pace, SLOWEST) : short ? this.hurry : Math.max(1, this.hurry / pace);
      this.texelPx = Math.min(Math.max(this.fits * this.hurry, before / pace), before * pace);
      // Wider than they need be: one more picture, which says whether the eye has come to rest.
      if (Math.abs(this.texelPx / before - 1) > 0.001 || this.texelPx > 1.001 * TEXEL_PX) this.changed = true;
    }
    const wanted = new Set(missing.map(r => text(r.name))), early = new Set(this.early.map(e => text(e.name)));
    this.early = this.early.filter(e => wanted.has(text(e.name)));
    // What this picture lacks first, then what is seen soonest; coarse pages before finer ones.
    this.queue = missing.filter(r => !early.has(text(r.name)) && !this.asked.has(text(r.name))).sort((a, b) => a.when - b.when || Number(a.balance ?? false) - Number(b.balance ?? false) || a.name.level - b.name.level).map(r => r.name);
  }
  /** What says which pages of a ground are read, besides the view: the same for the picture and for the width at rest. */
  private heightsOf(g: Ground): Heights { return wetGround(g.sphere.land!) && !g.sphere.land!.place?.bed ? { ...this.heights, drowned: DROWNED_KM } : this.heights; }
  private readonly heights: Heights;
  /**
   * The narrowest texels of a fixed row of widths whose pages fit: the same whatever was drawn before. It goes on from the width it had, one
   * count of each ground a picture, so that no picture is late for it: the width may only change slowly anyway. After a cut, a few at once.
   */
  private widthAtRest(views: { g: Ground; views: GroundView[] }[], room: number, counts: number): number {
    const fits = (step: number) => {
      let read = 0;
      // Only whether they fit is asked: a width far too narrow reads tens of thousands, and the count ends with the first one too many.
      for (const { g, views: [view] } of views) { read += choose(this.table, this.heightsOf(g), g.row, g.sphere.radiusM / 1e3, [view!], TEXEL_PX * 1.1 ** step, Infinity, finestLevel(g.sphere.radiusM), room - read).length; if (read > room) return false; }
      return true;
    };
    let step = Math.max(0, Math.round(Math.log(this.fits / TEXEL_PX) / Math.log(1.1))), more = true;
    // Each page that comes may change which are read by a few. The width found stands until the last one is here, and is counted again then.
    if (this.found && (this.given || this.queue.length || this.early.length)) return TEXEL_PX * 1.1 ** step;
    for (let k = 0; k < counts && more; k++) {
      // This width is known to fit: does the next narrower one? If not, this is it.
      if (this.narrower) { if (step > 0 && fits(step - 1)) step--; else more = this.narrower = false; }
      else if (fits(step)) this.narrower = true;
      else step++;
    }
    this.found = !more;
    // Another picture goes on from here.
    if (more) this.changed = true;
    return TEXEL_PX * 1.1 ** step;
  }
  private job(name: PageName): PageJob | undefined {
    const g = this.grounds.find(x => x.row === name.ball);
    return g && { land: g.sphere.land!, radiusM: g.sphere.radiusM, face: name.face, level: name.level, i: name.i, j: name.j };
  }
  private next(): void {
    if (this.options.make) return;
    // A landform solves its own ground first, once in each worker. A world of planet-geology takes a core of its own in each worker, some hundreds of MB and up to a minute.
    const heavy = this.grounds.some(g => g.sphere.land!.made && (geologyOf(g.sphere.land!.made) || siteOf(g.sphere.land!.made))), count = this.options.makers ?? (heavy ? 1 : Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 4) - 3)));
    while (this.queue.length) {
      let w = this.makers.find(x => x.given === 0) ?? this.makers.find(x => x.given < AHEAD);
      if (this.makers.length < count && w?.given !== 0) this.makers.push(w = { maker: (this.options.maker ?? workerMaker)(), given: 0 });
      if (!w) return;
      const name = this.queue.shift()!, to = w, key = this.grounds.find(g => g.row === name.ball)!.key, clock = this.table.now, since = performance.now();
      to.given++; this.given++;
      this.asked.add(text(name));
      const here = () => this.grounds.some(g => g.row === name.ball && g.key === key);
      to.maker.ask(this.job(name)!, (page, ms) => {
        to.given--; this.given--;
        this.made.workMs += ms;
        if (here()) {
          this.asked.delete(text(name)); this.failed.delete(text(name));
          this.early.push({ name, page });
          this.made.longestMs = Math.max(this.made.longestMs, performance.now() - since);
          this.wait += 0.1 * (this.table.now - clock - this.wait);
        }
        this.next();
        this.onPage();
      }, why => {
        to.given--; this.given--;
        if (here()) {
          const n = (this.failed.get(text(name)) ?? 0) + 1;
          // The next picture asks for it again, or no more.
          this.asked.delete(text(name)); this.failed.set(text(name), n); this.changed = true;
          if (n >= TRIES) noteFault(`The page of ground ${text(name)} failed ${n} times; ${name.level ? 'the coarser one stands' : 'the ball is drawn without ground'}.`, why);
        }
        this.onPage();
      });
    }
  }

  /** Put up to `most` made pages in the store, coarse ones first; one whose coarser page is not here waits for it. */
  private takeIn(most: number): boolean {
    if (!this.early.length) return false;
    this.early.sort((a, b) => a.name.level - b.name.level);
    const wait: typeof this.early = [];
    let came = 0;
    for (const e of this.early) {
      const g = this.grounds.find(x => x.row === e.name.ball);
      if (!g || this.table.find(e.name) >= 0) continue;
      if (came >= most || e.name.level && this.table.find({ ...e.name, level: e.name.level - 1, i: e.name.i >> 1, j: e.name.j >> 1 }) < 0) { wait.push(e); continue; }
      // Before the ball has all its faces it is a plain sphere, and what comes is no change of the picture.
      const slot = this.table.take(e.name, this.picture, g.faces < 6);
      if (slot >= 0) { this.put(g, slot, e.name, e.page); came++; }
    }
    this.early = wait; this.count += came;
    return came > 0;
  }

  private put(g: Ground, slot: number, name: PageName, page: Page): void {
    const at = [slot % SIDE * STORE, Math.floor(slot / SIDE) % SIDE * STORE, Math.floor(slot / PER_LAYER)] as const, q = this.device.queue;
    const texels = { height: halves(page.height), share: page.share, state: page.state, cover: page.cover };
    for (const tile of TILES) q.writeTexture({ texture: this.tiles[tile], origin: at }, texels[tile] as Uint8Array<ArrayBuffer>, { bytesPerRow: STORE * 4 }, [STORE, STORE]);
    holdPage(g.sphere.land!, g.sphere.radiusM, name, page);
    const { low, high } = boundsKm(page), o = slot * HEAD_FLOATS, patch = patchOf(g.sphere.radiusM / 1e3, name.face, name.level, name.i, name.j);
    this.mid.set(patch.mid, 3 * slot); this.reach[slot] = patch.reach;
    this.low[slot] = low; this.high[slot] = high + 1e-6 * Math.abs(high); this.steep[slot] = page.steepest;
    HeadRows.writeSome({ page: { mid: page.midM / 1e3, names: page.names.slice(0, 4).reduce((a, n, c) => a | (n + 1) << 8 * c, 0), high: this.high[slot]!, steep: page.steepest } }, this.head, slot * HeadRows.rows);
    this.head.set(page.rest, o + HeadRows.float('rest'));
    this.bits.set([this.table.names[3 * slot]! | page.names[4] << 16, name.i, name.j], o + HeadRows.float('name'));
    this.mix.set(mixOf(page), SOILS * slot);
    this.table.turned.add(slot);
    for (let up = this.table.above(slot); up >= 0; up = this.table.above(up)) {
      if (this.high[up]! >= this.high[slot]! && this.steep[up]! >= page.steepest && this.low[up]! <= low) break;
      this.low[up] = Math.min(this.low[up]!, low);
      this.head[up * HEAD_FLOATS + HIGH] = this.high[up] = Math.max(this.high[up]!, this.high[slot]!);
      this.head[up * HEAD_FLOATS + STEEP] = this.steep[up] = Math.max(this.steep[up]!, page.steepest);
      this.table.turned.add(up);
    }
    if (name.level === 0) {
      g.faces++;
      for (let k = 0; k < STORE * STORE; k++) {
        let rest = 1;
        page.names.forEach((n, c) => { const v = shareOf(page, k, c); g.sum[n]! += v; rest -= v; });
        page.rest.forEach((v, n) => { g.sum[n]! += Math.max(rest, 0) * v; });
      }
    }
    this.made.pages++;
  }
  /** Changed words of the table and heads to the graphics card. */
  private send(): void {
    const { entries, dirty, turned, since } = this.table, q = this.device.queue;
    for (const at of dirty) q.writeBuffer(this.heads, 4 * at, entries, at, 1);
    for (const s of turned) { this.head[s * HEAD_FLOATS + SINCE] = since[s]!; q.writeBuffer(this.heads, entries.byteLength + 4 * s * HEAD_FLOATS, this.head, s * HEAD_FLOATS, HEAD_FLOATS); }
    dirty.clear(); turned.clear();
  }

  /** Share of light a whole sphere sends back in each channel: what it has as a point. Null until its ground is there. */
  mean(id: string, bands: Bands): V3 | null {
    const g = this.of(id);
    if (!g || g.faces < 6) return null;
    const all = g.sum.reduce((a, b) => a + b, 0);
    return [0, 1, 2].map(c => brightOf(g.sphere.land!) * listOf(g.sphere.land!).reduce((a, name, n) => a + g.sum[n]! / all * inBand(bands, c, um => groundSent(name, um, g.sphere.land!.planet?.ground, g.sphere.land!.planet?.leaf)), 0)) as V3;
  }

  /** Share of light that the ground about a place sends back in each channel, of a page some 50 m wide, or of the finest there is; `way`: from the middle, any length. Null: nothing is known. */
  colourAt(id: string, way: V3, bands: Bands): V3 | null {
    const g = this.of(id); if (!g) return null;
    const { face, u, v } = faceOf(way), at = (x: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor((x + 1) / 2 * n)));
    for (let level = Math.min(finestLevel(g.sphere.radiusM), Math.max(0, Math.round(Math.log2(texelM(g.sphere.radiusM, 0) / ABOUT_TEXEL_M)))); level >= 0; level--) {
      const n = 2 ** level, slot = this.table.find({ ball: g.row, face, level, i: at(u, n), j: at(v, n) }); if (slot < 0) continue;
      const o = SOILS * slot, land = g.sphere.land!, painted = this.bits[slot * HEAD_FLOATS + HeadRows.float('page', 'names')]! & 255;
      if (painted === PAINTED + 1) return [0, 1, 2].map(c => PAINT_UM.reduce((a, _, k) => a + this.mix[o + k]! * inBand(bands, c, um => paintIn(um)[k]!), 0)) as V3;
      return [0, 1, 2].map(c => brightOf(land) * listOf(land).reduce((a, name, k) => a + (this.mix[o + k] ? this.mix[o + k]! * inBand(bands, c, um => groundSent(name, um, land.planet?.ground)) : 0), 0)) as V3;
    }
    return null;
  }

  /** What a whole sphere sends out by its heat at every place, its soils mixed as on all of it; `name` says when it is another. */
  glow(id: string, bands: Bands): { name: string; map: () => Float32Array<ArrayBuffer> } | null {
    const g = this.of(id), heat = g?.heat;
    if (!g || g.faces < 6 || !heat) return null;
    const all = g.sum.reduce((a, b) => a + b, 0), rows = listOf(g.sphere.land!), share = rows.map((_, n) => Math.round(g.sum[n]! / all * 50) / 50);
    return { name: g.heatKey + share, map: () => glowMap(heat, rows.map((n, k) => ({ share: share[k]!, sent: um => reflectance(warmAs(n, rows), um) })), bands) };
  }

  /** Before the frame's spheres are laid out: which grounds are there is known after it. */
  update(scene: BodyScene, camera: CameraState, frames: FlightFrames, seconds: number, debug = false): void {
    if (debug !== !!this.patches) {
      this.patches = debug ? new GroundPatches(this.table.capacity) : undefined;
      this.changed = true;
    }
    if (this.grounds.length) this.follow(scene, camera, frames, seconds);
  }

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, pixelAngle: number): void {
    if (!this.grounds.length) return;
    const suns = f.sourceRow.map(r => f.order[r]!), d = this.shared;
    LandsRows.writeSome({ head: { now: this.table.now, mask: this.table.entries.length - 1 } }, d);
    PAINT_UM.forEach((_, k) => d.set([0, 1, 2].map(c => inBand(bands, c, um => paintIn(um)[k]!)), 4 * (LandsRows.at.paint + k)));
    this.device.queue.writeBuffer(this.data, 0, d);
    for (const g of this.grounds) this.body(g, scene, camera, frames, f, bands, suns, pixelAngle);
  }
  /** The ground the eye is lowest over, and the eye from that world's middle: where a grain could be seen. */
  get under(): { sphere: Sphere; row: number; n: V3; highM: number } | null {
    const g = this.grounds.reduce<Ground | null>((a, x) => x.eye && (!a || x.eye.highM < a.eye!.highM) ? x : a, null);
    return g?.eye ? { sphere: g.sphere, row: g.row, ...g.eye } : null;
  }

  private body(g: Ground, scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, suns: Sphere[], pixelAngle: number): void {
    const s = g.sphere, d = g.f32, ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, on = (v: V3) => unit(convertVector(v, scene.frame, ground) as V3);
    viewAxes(camera, frames, ground).forEach((a, k) => d.set([...a, 0], LandBodyRows.float('axes') + 4 * k));
    const day = f.days.find(x => x.sphere === s)!.day, k = ground.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), ground).offset.map(x => x * k) as V3, far = Math.hypot(...eye);
    const n = eye.map(x => x / far) as V3;
    g.eye = { n, highM: far * 1e3 - s.radiusM };
    LandBodyRows.writeSome({
      pole: { ...xyz(on(day.pole)), radius: s.radiusM / 1e3 }, noon: { ...xyz(on(day.noon)), top: TOP_M / 1e3 },
      measure: { bottom: BOTTOM_M / 1e3, pixel: pixelAngle, levels: Math.min(finestLevel(s.radiusM), Math.max(0, this.made.deepest)), shade: shadeS(s) },
      under: { ...xyz(n), above: far - s.radiusM / 1e3 }, texel: { px: this.texelPx, ...lawOf(s.land!) },
    }, d);
    cellsOf(n, d.subarray(LandBodyRows.float('on'), HEAT_AT));
    if (this.patches) return this.device.queue.writeBuffer(this.data, 4 * (SHARED + g.row * BODY), d, 0, HEAT_AT);
    const green = SourceRows.float('flux', 'g'), watts = LandBodyRows.float('watts');
    suns.slice(0, SUNS).forEach((x, q) => { d[watts + 4 * q] = x.albedo !== undefined ? 0 : STEFAN * x.temperatureK ** 4 * (x.radiusM / AU_M) ** 2 / Math.max(f.sources[q * SOURCE_FLOATS + green]!, 1e-30); });
    // Its soils: what they send back and take in, and, when the bands are new, what they send out at every heat.
    const list = listOf(s.land!), much = brightOf(s.land!);
    list.forEach((name, n) => {
      const [r, green_, b] = [0, 1, 2].map(c => much * inBand(bands, c, um => groundSent(name, um, s.land!.planet?.ground, s.land!.planet?.leaf))) as [number, number, number], row = LandBodyRows.at.soils + n * SoilRows.rows;
      SoilRows.writeSome({ sent: { r, g: green_, b, inertia: SUBSTANCES[warmAs(name, list)].rock ? ROCK : LOOSE } }, d, row);
      d.set(suns.slice(0, SUNS).map(x => x.albedo === undefined ? 1 - sentBack(warmAs(name, list), x.temperatureK) : 0), 4 * row + SoilRows.float('takes'));
    });
    const colours = JSON.stringify(bands), fresh = g.glowKey !== colours;
    if (fresh) { g.glowKey = colours; list.forEach((name, n) => d.set(glowOf(warmAs(name, list), bands, colours), GLOW_AT + 4 * n * GLOWS));
      // Its melt and crust glow as black bodies do, by the last row.
      if (lawOf(s.land!).hot !== 0) d.set(glowOf('shade', bands, colours), GLOW_AT + 4 * (SOILS - 1) * GLOWS); }
    // Heat moves with the suns' heights and distances only: the columns count from the first one.
    const stars = suns.filter(x => x.albedo === undefined), key = heatKey(day, stars, s.land!), warmed = key !== g.heatKey;
    if (warmed) {
      g.heatKey = key;
      const heat = g.heat = HEATS.get(key, () => heatOf(day, stars, s.land!)), kinds = listOf(s.land!).length;
      for (let at = 0; at < ROWS * COLUMNS; at++) for (let n = 0; n < kinds; n++) d[HEAT_AT + at * SOILS + n] = heat[at * kinds + n]!;
    }
    this.device.queue.writeBuffer(this.data, 4 * (SHARED + g.row * BODY), d, 0, fresh ? BODY : warmed ? GLOW_AT : HEAT_AT);
  }

  destroy(): void {
    this.gone = true; this.giveTurn();
    for (const w of this.makers) w.maker.stop();
    for (const name of TILES) this.tiles[name].destroy();
    this.data.destroy(); this.heads.destroy();
  }
}

/** What a soil sends out from COLDEST to HOTTEST: log of its light in the bands, and its share of a black body's whole heat. The same for every ground: the last lists are kept. */
const GLOWN = new Map<string, Float32Array>();
function glowOf(name: Substance, bands: Bands, colours: string): Float32Array {
  const key = name + colours, old = GLOWN.get(key);
  if (old) return old;
  const out = new Float32Array(4 * GLOWS);
  for (let k = 0; k < GLOWS; k++) {
    const T = COLDEST * (HOTTEST / COLDEST) ** (k / (GLOWS - 1));
    // The share sent out goes with each wavelength's own light, and only then is the mean of the band taken.
    for (let c = 0; c < 3; c++) out[4 * k + c] = Math.max(-80, Math.log(bands.channels[c]!.reduce((a, [um, w]) => a + w * (1 - reflectance(name, um / (1 + bands.z))) * radiance(T, um, bands.z), 0)));
    out[4 * k + 3] = 1 - sentBack(name, T);
  }
  if (GLOWN.size > 64) GLOWN.clear();
  GLOWN.set(key, out);
  return out;
}

// The heat of every soil under these suns: the same for all dry grounds that have them, and one for each living planet, whose air decides.
const HEATS = new Kept<Float32Array>(), SENDS = new Map<string, Float64Array>();
const heatKey = (day: Day, suns: readonly Sphere[], { planet, made }: Pick<Land, 'planet' | 'made'>) => JSON.stringify([day.suns, day.spin, suns.map(x => x.temperatureK), ...planet ? [planet] : [], ...made ? [made] : []]);
function* heatOf(day: Day, suns: readonly Sphere[], { planet, made }: Pick<Land, 'planet' | 'made'>): Generator<void, Float32Array> {
  const soils: Soil[] = [];
  const list = listOf({ planet, made });
  for (const name of list.map(n => warmAs(n, list))) {
    const emits = (T: number) => 1 - sentBack(name, T);
    let sends = SENDS.get(name);
    if (!sends) { SENDS.set(name, sends = sendsOf(emits)); yield; }
    soils.push({ inertia: SUBSTANCES[name].rock ? ROCK : LOOSE, takes: suns.map(x => 1 - sentBack(name, x.temperatureK)), emits, sends });
  }
  if (planet) return livingHeat(planet, day.spin, soils);
  return yield* groundHeatSteps(day.suns, day.spin, soils);
}
/** Ahead of the first picture of a ground, in slices. */
export const heatSoon = (day: Day, suns: readonly Sphere[], land: Pick<Land, 'planet' | 'made'>) => HEATS.soon(heatKey(day, suns, land), () => heatOf(day, suns, land));

/** Mean over a channel's wavelengths, where the ground is: before the shift to the red. */
const inBand = (b: Bands, c: number, f: (um: number) => number) => {
  let sum = 0, all = 0;
  for (const [um, w] of b.channels[c]!) { sum += w * f(um / (1 + b.z)); all += w; }
  return all ? sum / all : f(b.channels[c]![0]![0] / (1 + b.z));
};

const F = new Float32Array(1), U = new Uint32Array(F.buffer);
function halves(v: Float32Array): Uint16Array {
  const out = new Uint16Array(v.length);
  for (let i = 0; i < v.length; i++) {
    F[0] = v[i]!;
    const x = U[0]!, e = (x >>> 23 & 255) - 112, sign = x >>> 16 & 0x8000, m = x & 0x7fffff;
    // Rounded to the nearest; what is too small for a normal number is kept as a smaller one.
    out[i] = sign | (e >= 31 ? 0x7bff : e > 0 ? (e << 10) + (m + 0x1000 >>> 13) : e > -10 ? (m | 0x800000) + (1 << 13 - e) >>> 14 - e : 0);
  }
  return out;
}
