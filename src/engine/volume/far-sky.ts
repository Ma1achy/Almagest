/**
 * The far sky: near a star, a planet or a hole the galaxy round the camera is kept by direction, as light and dust in four
 * depth layers, and read instead of marched. The store is tiles of a cube's faces at the picture's own resolution, each with
 * the eye it was made for. A tile is a small closure page: the march, its cuts and its texels are the pages' own (closure.ts,
 * cl_build), so there is no second march. Layout and reader: far-sky.wgsl.
 *
 * A tile is marched whole into a scratch texture and only then copied to its slot, so one being renewed is shown as it was.
 * Until every direction in view has a tile the frame is marched as without the store.
 */
import { computePipeline } from '../gpu/pipelines';
import { cameraEye, cameraFocalPx, cameraFrame, cameraRotationMatrix, mat3ToQuat, type CameraState } from '../../core/camera';
import { CLOSURE_DEFAULTS, LIGHT, PIECE_SLOT, pieces, U_FLOATS, writeObsCamera, type ClosureHost, type ClosurePipes, type ClosureScene, type Pieces } from './closure';
import { DV_HII_READS, DV_READS } from './reads';

export const TILE = 64, EDGE = 2, SLOT = TILE + 2 * EDGE;
/** DvAcc of dust-volume-march.wgsl. */
const ACC_BYTES = 96;
const ACROSS = 16, LAYERS = 4, MAP = 1024, PROBE = 32, NONE = 0xffffffff;
/** Level of the tiles that cover all directions, for what lies between those in view and for reads from anywhere: 128 texels a face. */
const FLOOR = 1;
/** A turn brings directions into view faster than their tiles are made: until then they are read from tiles this many levels coarser, kept a ring ahead. */
const AHEAD = 2;
/** Finest level: beyond it 32-bit directions no longer tell texels apart, and the frame is marched. */
const FINEST = 12;
/** Radii of the spheres between the layers, scene units, and the ends of a ray. */
const CUTS = [0.02, 0.2, 1.2] as const, NEAR = 1e-5, FAR = 40;
/** Dust and stars nearer than this are few enough to be judged by it, scene units (1.3 pc where a unit is 4.7 kpc): what one may move before a tile is renewed. */
const NEAREST = 2.8e-4;
/** Most tiles kept for directions outside the view. */
const ASKED = 64;
/** Frames in which a tile passes over from the coarser one that stood in for it. */
const PASSES = 16;
const DRIFT = 0.5;       // texels something at NEAREST may slide before its tile is made again
/** Something this far, scene units (300 pc), may slide a texel at most: past that the store is not read. */
const HELD_AT = 0.0635;

export interface FarSkyOptions {
  on: boolean;
  /** The one setting that bounds the cost: tiles marched a frame. */
  tiles: number;
  /** Of these, once a view has been whole: what a turn needs next. Until it is there coarser tiles stand in. */
  turning: number;
  /** Rays a texel. */
  points: number;
  /** Tiles kept, in rows of 16 (at most 512): those in view, a ring round them, the coarse ones a turn falls back on, and the floor. */
  slots: number;
}
export const FAR_SKY: FarSkyOptions = { on: false, tiles: 4, turning: 4, points: 4, slots: 384 };

/** Rows of a face's camera: x, y, and backwards, as cameraRotationMatrix gives them. Face 2a + s looks along axis a, backwards where s = 1. */
export function faceAxes(face: number): number[] {
  const a = face >> 1, s = face & 1 ? -1 : 1, m = new Array<number>(9).fill(0);
  m[(a + 1) % 3] = 1; m[3 + (a + 2) % 3] = -s; m[6 + a] = -s;
  return m;
}
/** Face of a direction, and its place there from 0 to 1 (fs_place). */
export function placeOf(d: readonly number[]): { face: number; u: number; v: number } {
  const m = d.map(Math.abs), a = m[1]! > m[0]! && m[1]! >= m[2]! ? 1 : m[2]! > m[0]! ? 2 : 0, s = d[a]! < 0 ? -1 : 1;
  const half = (x: number) => Math.min(1, Math.max(0, 0.5 * x / Math.max(m[a]!, 1e-300) + 0.5));
  return { face: 2 * a + (s < 0 ? 1 : 0), u: half(d[(a + 1) % 3]!), v: half(-s * d[(a + 2) % 3]!) };
}
/** A tile's name: level, face, row, column. */
export const nameOf = (level: number, face: number, x: number, y: number) => ((level << 27) | (face << 24) | (y << 12) | x) >>> 0;
export const partsOf = (name: number) => ({ level: name >>> 27, face: (name >>> 24) & 7, y: (name >>> 12) & 4095, x: name & 4095 });
const tileOf = (d: readonly number[], level: number) => {
  const p = placeOf(d), n = 2 ** level;
  return nameOf(level, p.face, Math.min(n - 1, Math.floor(p.u * n)), Math.min(n - 1, Math.floor(p.v * n)));
};
/** Level whose texels in the middle of a face are about those of the march, at most a sixth coarser. */
export const levelOf = (camera: CameraState) => Math.max(FLOOR, Math.ceil(Math.log2(cameraFocalPx(camera) / TILE) - 0.25));

/** Tiles the frame looks at, then those round them: what a turn needs next, and slivers the samples missed. */
export function tilesInView(camera: CameraState, level: number): { seen: number[]; round: number[] } {
  const r = cameraRotationMatrix(camera), f = cameraFocalPx(camera), n = 2 ** level;
  // A tile is TILE texels across at a face's middle, where it is widest in angle; at its corner under a third of that.
  const step = 2 * f / n / 6, nx = Math.min(256, Math.ceil(camera.width / step)), ny = Math.min(256, Math.ceil(camera.height / step)), seen = new Set<number>(), round = new Set<number>();
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx - 0.5) * camera.width / f, y = (j / ny - 0.5) * camera.height / f;
    seen.add(tileOf([0, 1, 2].map(k => r[k]! * x + r[3 + k]! * y - r[6 + k]!), level));
  }
  for (const name of seen) {
    const { face, x, y } = partsOf(name), m = faceAxes(face);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const a = 2 * (x + 0.5 + dx) / n - 1, b = 2 * (y + 0.5 + dy) / n - 1, t = tileOf([0, 1, 2].map(k => m[k]! * a + m[3 + k]! * b - m[6 + k]!), level);
      if (!seen.has(t)) round.add(t);
    }
  }
  return { seen: [...seen], round: [...round] };
}
export const floorTiles: readonly number[] = Array.from({ length: 6 * 4 ** FLOOR }, (_, i) => { const n = 2 ** FLOOR, q = i % (n * n); return nameOf(FLOOR, Math.floor(i / n / n), q % n, Math.floor(q / n)); });

/** Tiles a picture needs, whichever way it looks: a tile covers so many of its pixels. Fitted over every lens and direction (tests/unit/far-sky.test.ts), with room for those asked for outside the view. */
export const roomFor = (pixels: number, most: number): number => Math.min(most, ACROSS * Math.ceil((160 + 9e-4 * pixels) / ACROSS));

const hash = (name: number) => (Math.imul(name, 0x9e3779b1) >>> 16) % MAP;
/** The table the shader searches: pairs of name and slot. */
export function tileMap(tiles: ReadonlyMap<number, number>): Uint32Array {
  const m = new Uint32Array(2 * MAP).fill(NONE);
  for (const [name, slot] of tiles) {
    let h = hash(name), i = 0;
    while (m[2 * h] !== NONE) { h = (h + 1) % MAP; if (++i >= PROBE) throw Error('the far sky\'s table is too full'); }
    m[2 * h] = name; m[2 * h + 1] = slot;
  }
  return m;
}

/** Observation uniform of a tile: the frame's own, seen from the same eye through a face, moved so that the tile fills the picture. */
export function tileObs(obs: Float32Array, camera: CameraState, name: number): { obs: Float32Array; camera: CameraState } {
  const { level, face, x, y } = partsOf(name), size = 2 * SLOT, focal = TILE * 2 ** level, o = obs.slice();
  const c = { ...camera, mode: 'fly', flyPos: [...cameraEye(camera)], flyQuat: mat3ToQuat(faceAxes(face)), flyVel: undefined, flyBankRad: 0, goToFlight: null, aim: undefined, winding: 1, sensorShortMm: undefined, focalLength_mm: undefined,
    fovYDeg: 2 * Math.atan(size / 2 / focal) * 180 / Math.PI, width: size, height: size } as unknown as CameraState;
  writeObsCamera(o, c);
  // Texel h of the tile looks where texel TILE x - EDGE + h of the whole face does (cl_ray).
  o[3] = focal - 2 * (TILE * x - EDGE); o[7] = focal - 2 * (TILE * y - EDGE);
  return { obs: o, camera: c };
}

interface Kept { slot: number; eye: readonly number[]; version: number; used: number; /** The frame it came in, where a coarser one was shown in its place till then. */ came?: number }
interface Builder { obs: GPUBuffer; acc: GPUBuffer; u: GPUBuffer; seg: GPUTexture; dist: GPUTexture; cells: GPUTexture; regions: GPUBindGroup | null; bg: GPUBindGroup | null; group2: GPUBindGroup }

/** What to march next, most needed first: the coarse tiles a turn falls back on (`ahead`), what is seen and missing, the floor, what bent rays and mirrors miss, what is seen and worn or older than the tree, theirs, then the ring. */
export function wanted(kept: ReadonlyMap<number, Pick<Kept, 'eye' | 'version'>>, view: { seen: readonly number[]; round: readonly number[]; asked?: readonly number[]; ahead?: readonly number[] }, eye: readonly number[], version: number): number[] {
  const wear = (name: number) => {
    const t = kept.get(name);
    if (!t) return Infinity;
    const slid = Math.hypot(...eye.map((x, i) => x - t.eye[i]!)) * TILE / 2 * 2 ** partsOf(name).level / NEAREST / DRIFT;
    return Math.max(slid, t.version === version ? 0 : 1);
  };
  const worn = (list: readonly number[]) => list.map(name => [name, wear(name)] as const).filter(([, w]) => w >= 1).sort((a, b) => a[1] === b[1] ? 0 : b[1] - a[1]);
  const ahead = worn(view.ahead ?? []), seen = worn(view.seen), asked = worn(view.asked ?? []), floor = worn(floorTiles), missing = (l: typeof seen) => l.filter(([, w]) => w === Infinity), old = (l: typeof seen) => l.filter(([, w]) => w < Infinity);
  return [...new Set([...missing(ahead), ...missing(seen), ...missing(floor), ...missing(asked), ...old(seen), ...old(asked), ...old(ahead), ...worn(view.round), ...old(floor)].map(([name]) => name))];
}

export class FarSky {
  readonly light: GPUTexture;
  readonly dist: GPUTexture;
  readonly map: GPUBuffer;
  readonly eyes: GPUBuffer;
  readonly stats = { frames: 0, lists: 0, tiles: 0, rays: 0, fromStore: 0, /** Share of the last view read from coarser tiles. */ soft: 0 };
  private lens = ''; private level = FLOOR;
  /** This view, or the one it turned from, has been whole. */
  private begun = false;
  /** Pixels of the march's picture for one of the picture shown, a side: the light is counted by those that are shown. */
  scale = 1;
  /** Something in view is still to be marched: draw on. */
  pending = false;
  private readonly tiles = new Map<number, Kept>();
  private readonly asks = new Map<string, number[]>();
  private readonly viewU: GPUBuffer;
  private told = '';
  private readonly free: number[];
  private readonly builders: Builder[];
  private readonly u: GPUBuffer;
  private readonly pieceU: GPUBuffer;
  private readBg: GPUBindGroup | null = null;
  private key = '';
  private clock = 0;
  private drawn = '';

  constructor(private readonly dev: GPUDevice, private readonly host: ClosureHost, private readonly scene: Pick<ClosureScene, 'clip' | 'sampler' | 'peak' | 'starMap' | 'starLayers' | 'mapSampler' | 'blue'>,
    private readonly pipes: Pick<ClosurePipes, 'buildL' | 'uL' | 'buildPipe'>, private readonly readPipe: GPUComputePipeline, readonly options: FarSkyOptions, readonly room = options.slots) {
    const slots = Math.min(2 * ACROSS * ACROSS, room), rows = Math.ceil(slots / ACROSS), U = GPUTextureUsage;
    this.free = Array.from({ length: slots }, (_, i) => slots - 1 - i);
    const store = (label: string, format: GPUTextureFormat) => dev.createTexture({ label, format, size: [ACROSS * SLOT, rows * SLOT, LAYERS], usage: U.TEXTURE_BINDING | U.COPY_DST });
    this.light = store('far sky light', 'rgba16float'); this.dist = store('far sky distance', 'r32float');
    const buffer = (label: string, size: number, usage: number) => dev.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
    this.map = buffer('far sky map', 8 * MAP, GPUBufferUsage.STORAGE); this.eyes = buffer('far sky eyes', 16 * slots, GPUBufferUsage.STORAGE);
    this.u = buffer('far sky', 4 * U_FLOATS, GPUBufferUsage.UNIFORM);
    this.viewU = buffer('far sky view', 48, GPUBufferUsage.UNIFORM);
    const first = new Uint32Array(SLOT / 2 * PIECE_SLOT / 4);
    for (let k = 0; k < SLOT / 2; k++) first[k * PIECE_SLOT / 4] = k;
    this.pieceU = buffer('far sky rows', first.byteLength, GPUBufferUsage.UNIFORM); dev.queue.writeBuffer(this.pieceU, 0, first);
    this.builders = Array.from({ length: Math.max(1, options.tiles) }, () => {
      const obs = buffer('far sky tile camera', 320, GPUBufferUsage.UNIFORM), acc = buffer('far sky tile march', ACC_BYTES, GPUBufferUsage.UNIFORM), u = buffer('far sky tile', 4 * U_FLOATS, GPUBufferUsage.UNIFORM), cells = host.regions.grid(SLOT, SLOT);
      const scratch = (label: string, format: GPUTextureFormat) => dev.createTexture({ label, format, size: [SLOT, SLOT, LAYERS], usage: U.STORAGE_BINDING | U.COPY_SRC });
      // As a page's (closure.ts): the field filter of an averaged march, today's step, no cone hidden, the origin the live one.
      const a = new Float32Array(ACC_BYTES / 4); a.set([0, 0, 0, 1, options.points > 1 ? 0.03 : 0.12, 1, ...DV_READS]); a.set([cells.tile, ...DV_HII_READS], 20);
      dev.queue.writeBuffer(acc, 0, a);
      return { obs, acc, u, seg: scratch('far sky tile light', 'rgba16float'), dist: scratch('far sky tile distance', 'r32float'), cells: cells.texture, regions: null, bg: null,
        group2: dev.createBindGroup({ layout: pipes.uL, entries: [{ binding: 2, resource: { buffer: u } }, { binding: 3, resource: { buffer: this.pieceU, size: 16 } }] }) };
    });
  }

  get bytes(): number { return this.light.width * this.light.height * LAYERS * 12 + this.builders.length * SLOT * SLOT * LAYERS * 12; }

  /** The march's inputs again: a new scene brings its own table of the dust's light. `out`: the planes the reader writes. */
  bind(table: GPUTexture, emit: GPUBuffer, out: readonly GPUTextureView[]): void {
    const { dev, scene } = this, arr = { dimension: '2d-array' as const };
    for (const b of this.builders) {
      b.regions = this.host.regions.group(b.obs, b.acc, table, b.cells);
      const e: [number, GPUBindingResource][] = [[0, { buffer: b.obs }], [1, { buffer: scene.clip }], [6, { buffer: emit }], [9, scene.sampler], [10, { buffer: scene.peak }], [12, b.dist.createView(arr)], [30, b.seg.createView(arr)],
        [20, scene.starMap.createView()], [33, scene.starLayers.createView()], [21, scene.mapSampler], [26, { buffer: b.acc }], [31, { buffer: scene.blue }], [32, table.createView()], [34, b.cells.createView()]];
      b.bg = dev.createBindGroup({ label: 'far sky tile', layout: this.pipes.buildL, entries: e.map(([binding, resource]) => ({ binding, resource })) });
    }
    const read: GPUBindingResource[] = [{ buffer: this.u }, this.light.createView(arr), this.dist.createView(arr), { buffer: this.map }, { buffer: this.eyes }, ...out];
    this.readBg = dev.createBindGroup({ label: 'far sky read', layout: this.readPipe.getBindGroupLayout(0), entries: read.map((resource, binding) => ({ binding, resource })) });
    this.drawn = '';
  }
  destroy(): void {
    for (const t of [this.light, this.dist, ...this.builders.flatMap(b => [b.seg, b.dist, b.cells])]) t.destroy();
    for (const b of [this.map, this.eyes, this.u, this.viewU, this.pieceU, ...this.builders.flatMap(b => [b.obs, b.acc, b.u])]) b.destroy();
  }
  /**
   * Directions, scene axes, that `who` reads outside the view (a hole's bent rays, a mirror), and how wide one of its pixels is there, radians. Tiles for
   * them are made within the same budget; until then the coarse floor answers. They hold until `who` asks again; an empty list ends it.
   */
  ask(who: string, directions: readonly (readonly number[])[], radians: number): void {
    // As in the view: a tile is TILE texels of two march pixels. No more than the view may use of the store.
    const level = Math.min(FINEST, Math.max(FLOOR, Math.ceil(Math.log2(1 / Math.max(radians, 1e-9) / TILE) - 0.25))), names = new Set<number>();
    for (const d of directions) { if (names.size >= ASKED) break; names.add(tileOf(d, level)); }
    if (names.size) this.asks.set(who, [...names]); else this.asks.delete(who);
  }
  private asked(): number[] { return [...new Set([...this.asks.values()].flat())].slice(0, ASKED); }
  /** What far-sky-light.wgsl reads, in its order: the view, light, distances, the table, the eyes. */
  reader(): GPUBindingResource[] {
    const arr = { dimension: '2d-array' as const };
    return [{ buffer: this.viewU }, this.light.createView(arr), this.dist.createView(arr), { buffer: this.map }, { buffer: this.eyes }];
  }
  /** Nothing kept describes the scene any more. */
  private clear(): void { for (const t of this.tiles.values()) this.free.push(t.slot); this.tiles.clear(); this.begun = false; }

  /** Inside a galaxy, or on the way out of it: a distant camera has its pages. */
  static fits(camera: CameraState): boolean { const f = cameraFrame(camera); return f.shift !== f.axial && levelOf(camera) <= FINEST; }

  /**
   * March the tiles this frame may, then draw the planes. False: the store cannot show this view yet, and the caller marches.
   * `key`: what the tiles depend on beside the eye. `version`: of the tree they were marched through; `settled`: it is whole for this eye.
   */
  frame(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, key: string, version: string | number, settled: boolean, vt: GPUBindGroup, by?: Pieces, draws = true): boolean {
    this.clock++; this.stats.frames++;
    if (key !== this.key) { this.clear(); this.key = key; this.versions.clear(); }
    const eye = cameraEye(camera), now = this.versionOf(version);
    // More in view than two thirds of what may be kept: coarser, so that the cost stays bounded. How many are in view hangs on where the cube's edges
    // lie, so a level once left stays left for this lens: every change of level is a store that begins anew.
    const lens = `${cameraFocalPx(camera)},${camera.width},${camera.height}`;
    if (lens !== this.lens) { this.lens = lens; this.level = levelOf(camera); }
    let view = tilesInView(camera, this.level);
    while (this.level > FLOOR && view.seen.length > this.options.slots * 2 / 3) view = tilesInView(camera, --this.level);
    const level = this.level;
    const coarse = level - AHEAD > FLOOR ? tilesInView(camera, level - AHEAD) : null, ahead = coarse ? [...coarse.seen, ...coarse.round] : [];
    // Not before the first view is whole: until then nothing falls back on them.
    const asked = this.asked(), list = settled ? wanted(this.tiles, { ...view, asked, ahead: this.begun ? ahead : [] }, eye, now) : [],  todo = list.slice(0, this.begun ? Math.min(this.options.turning, this.builders.length) : this.builders.length);
    for (const name of [...view.seen, ...floorTiles, ...asked, ...ahead, ...view.round]) { const t = this.tiles.get(name); if (t) t.used = this.clock; }
    // What is in view and not here yet is read from a coarser tile until now.
    this.stoodIn = new Set(this.begun && draws ? view.seen : []);
    this.march(enc, camera, obs, todo, eye, now, vt, by);
    // Readers by direction are drawn before the tiles of a frame: they need one more to show the last of them.
    this.pending = list.length > (draws ? todo.length : 0) || !settled;
    const slid = (name: number) => { const t = this.tiles.get(name); return !!t && Math.hypot(...eye.map((x, i) => x - t.eye[i]!)) * TILE / 2 * 2 ** level > HELD_AT; };
    const missing = view.seen.filter(name => !this.tiles.has(name)).length, floor = !floorTiles.some(name => !this.tiles.has(name));
    // A cut to another direction has no coarse tiles there either, and is marched: softness over a new picture would be seen to settle.
    const whole = floor && !view.seen.some(slid) && (!missing || this.begun && coarse !== null && !coarse.seen.some(name => !this.tiles.has(name) || slid(name)));
    if (whole && !missing) this.begun = true;
    if (!whole) this.begun = false;
    this.stats.soft = whole ? missing / view.seen.length : 0;
    this.tell(obs, whole, Math.max(level, ...asked.map(name => partsOf(name).level)));
    this.list(eye);
    if (this.passing && draws) this.pending = true;
    // Kept for bent rays only: the view itself is marched as ever.
    if (!whole || !draws) return false;
    this.show(enc, camera, obs, eye, level);
    this.stats.fromStore++;
    return true;
  }

  /**
   * For readers by direction: whether the store may be read, and how. The march's light is per unit of source area, and a middle pixel covers obs[29] of it
   * and 1 / focal^2 steradians (renderGrid): so times both it is per steradian, the same through every lens.
   */
  private tell(obs: Float32Array, whole: boolean, fine: number): void {
    const u = new Float32Array(12), sr = obs[29]! * (obs[49]! / this.scale) ** 2 / LIGHT, now = `${whole}|${fine}|${sr},${obs[36]},${obs[37]},${obs[38]}`;
    if (now === this.told) return;
    this.told = now;
    u.set([...CUTS, FAR, obs[36]!, obs[37]!, obs[38]!, sr]); new Uint32Array(u.buffer).set([fine, FLOOR, +whole, 0], 8);
    this.dev.queue.writeBuffer(this.viewU, 0, u);
  }
  private listed = '';
  /** A tile passes over from a coarser one: more frames are wanted. */
  private passing = false; private stoodIn: ReadonlySet<number> = new Set();
  /** Which slot holds which direction, and each tile's eye less this frame's: for every reader, also when the view itself is marched. */
  private list(eye: readonly number[]): void {
    const under = (t: Kept) => t.came === undefined ? 0 : 1 - (this.clock - t.came) / PASSES;
    const was = this.passing; this.passing = false; for (const t of this.tiles.values()) if (under(t) > 0) this.passing = true; else t.came = undefined;
    // Drawn anew while a tile passes over, and once more when it is there.
    if (was || this.passing) this.drawn = '';
    const at = `${eye}|${this.stats.tiles}|${this.passing ? this.clock : ''}|${[...this.tiles.keys()].join()}`;
    if (at === this.listed) return;
    this.listed = at; this.stats.lists++;
    const eyes = new Float32Array(this.eyes.size / 4);
    for (const t of this.tiles.values()) eyes.set([...t.eye.map((x, i) => x - eye[i]!), Math.max(0, under(t))], 4 * t.slot);
    this.dev.queue.writeBuffer(this.eyes, 0, eyes);
    this.dev.queue.writeBuffer(this.map, 0, tileMap(new Map([...this.tiles].map(([name, t]) => [name, t.slot]))) as Uint32Array<ArrayBuffer>);
  }
  /** The camera has left what the store is for: its readers show what they did without it. */
  rest(): void { this.pending = false; if (this.told) this.tell(new Float32Array(80), false, FLOOR); }

  private readonly versions = new Map<string | number, number>();
  private versionOf(v: string | number): number { let n = this.versions.get(v); if (n === undefined) { this.versions.clear(); this.versions.set(v, n = this.clock); } return n; }

  /** A slot: a free one, or that of the tile used longest ago. */
  private take(): number | null {
    const f = this.free.pop();
    if (f !== undefined) return f;
    let old: number | null = null, when = this.clock;
    for (const [name, t] of this.tiles) if (t.used < when) { when = t.used; old = name; }
    if (old === null) return null;
    const { slot } = this.tiles.get(old)!; this.tiles.delete(old); return slot;
  }

  private march(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, todo: readonly number[], eye: readonly number[], version: number, vt: GPUBindGroup, by?: Pieces): void {
    if (!todo.length) return;
    let spent = 0, pass = enc.beginComputePass({ label: 'closure march' });
    const made: [number, Builder][] = [], { points } = this.options;
    todo.forEach((name, i) => {
      const b = this.builders[i]!, t = tileObs(obs, camera, name), u = new Float32Array(U_FLOATS);
      this.dev.queue.writeBuffer(b.obs, 0, t.obs as Float32Array<ArrayBuffer>);
      u.set([...CUTS, NEAR, NEAR, FAR, 0, LIGHT, SLOT, SLOT, FAR, 0, 0, 0, SLOT, SLOT, obs[36]!, obs[37]!, obs[38]!, obs[29]!], 32);
      new Uint32Array(u.buffer).set([0, SLOT / 2, 1, points], 52);
      u.set([0, 0, 1, CLOSURE_DEFAULTS.smooth], 56);
      for (let p = 0; p < points; p++) u.set([this.host.halton(p + 1, 5), this.host.halton(p + 1, 2), this.host.halton(p + 1, 3)], 60 + 4 * p);
      this.dev.queue.writeBuffer(b.u, 0, u);
      if (i === 0) this.host.light(pass, t.camera);
      this.host.regions.fill(pass, b.regions!, b.cells);
      const ms = by ? by.ms(SLOT * SLOT * points) : 0;
      for (const [from, n] of by ? pieces(SLOT / 2, ms, by.budget) : [[0, SLOT / 2] as const]) {
        const each = ms * n / (SLOT / 2);
        if (by && spent > 0 && spent + each > by.budget) { pass.end(); by.cut(spent); spent = 0; pass = enc.beginComputePass({ label: 'closure march' }); }
        this.marchRows(pass, this.pipes.buildPipe, 2 * from, 2 * n, SLOT, (p, y, rows) => {
          p.setPipeline(this.pipes.buildPipe); p.setBindGroup(0, b.bg!); p.setBindGroup(1, vt); p.setBindGroup(2, b.group2, [y / 2 * PIECE_SLOT]);
          p.dispatchWorkgroups(Math.ceil(SLOT / 16), Math.ceil(rows / 2));
        });
        spent += each;
      }
      this.stats.tiles++; this.stats.rays += SLOT * SLOT * points;
      made.push([name, b]);
    });
    pass.end();
    for (const [name, b] of made) {
      const slot = this.tiles.get(name)?.slot ?? this.take();
      if (slot === null) continue;
      const origin = [slot % ACROSS * SLOT, Math.floor(slot / ACROSS) * SLOT, 0];
      enc.copyTextureToTexture({ texture: b.seg }, { texture: this.light, origin }, [SLOT, SLOT, LAYERS]);
      enc.copyTextureToTexture({ texture: b.dist }, { texture: this.dist, origin }, [SLOT, SLOT, LAYERS]);
      this.tiles.set(name, { slot, eye: [...eye], version, used: this.clock, ...(this.stoodIn.has(name) && !this.tiles.has(name) ? { came: this.clock } : {}) });
    }
    this.drawn = '';
  }
  /** Rows [y0, y0 + rows) of one march; `draw` draws any even stretch of them. Wrapped by captures on a shared chip as closure.ts's is (tools/gpu-safe/hook.mjs). */
  private marchRows(pass: GPUComputePassEncoder, _pipe: GPUComputePipeline, y0: number, rows: number, _width: number, draw: (pass: GPUComputePassEncoder, y: number, rows: number) => void): void { draw(pass, y0, rows); }

  sources(camera: CameraState, version: number | string) {
    const eye = cameraEye(camera), r = cameraRotationMatrix(camera), focal = cameraFocalPx(camera);
    const current = this.versions.get(version), level = this.level;
    return (x: number, y: number): import('./ray-reuse').RaySource => {
      const u = (2 * x + 1 - camera.width / 2) / focal, v = (2 * y + 1 - camera.height / 2) / focal;
      const dir = [0, 1, 2].map(i => r[i]! * u + r[3 + i]! * v - r[6 + i]!);
      for (let l = level; l >= FLOOR; l--) {
        const tile = tileOf(dir, l), found = this.tiles.get(tile);
        if (!found) continue;
        const age = Math.hypot(...eye.map((n, i) => n - found.eye[i]!)) * TILE / 2 * 2 ** level / HELD_AT;
        return { source: l === level ? 4 : 5, tile, age, motionPx: NaN, stale: found.version !== current || age > 1 };
      }
      return { source: 6, age: NaN, motionPx: NaN, stale: true };
    };
  }

  private show(enc: GPUCommandEncoder, camera: CameraState, obs: Float32Array, eye: readonly number[], level: number): void {
    const r = cameraRotationMatrix(camera), f = cameraFrame(camera), u = new Float32Array(U_FLOATS);
    u.set([r[0]!, r[1]!, r[2]!, camera.width / 2, r[3]!, r[4]!, r[5]!, camera.height / 2, r[6]!, r[7]!, r[8]!, cameraFocalPx(camera), 0, 0, 0, f.shift]);
    u.set([...CUTS, NEAR, NEAR, FAR, 0, LIGHT, SLOT, SLOT, FAR, 0, 0, 0, SLOT, SLOT, obs[36]!, obs[37]!, obs[38]!, obs[29]!], 32);
    new Uint32Array(u.buffer).set([level, FLOOR, 0, 0], 52);
    const at = `${eye}|${Array.prototype.join.call(u)}`;
    // The planes of the frame before stand.
    if (at === this.drawn) return;
    this.drawn = at;
    this.dev.queue.writeBuffer(this.u, 0, u);
    const pass = enc.beginComputePass({ label: 'far sky read' });
    pass.setPipeline(this.readPipe); pass.setBindGroup(0, this.readBg!);
    pass.dispatchWorkgroups(Math.ceil(Math.ceil(camera.width / 2) / 8), Math.ceil(Math.ceil(camera.height / 2) / 8));
    pass.end();
  }
}

/** The reader's pipeline, made in the background. */
export const farSkyPipe = (dev: GPUDevice, code: string): Promise<GPUComputePipeline> =>
  computePipeline(dev, 'far sky read', { layout: 'auto', compute: { module: dev.createShaderModule({ code, label: 'far sky read' }), entryPoint: 'main' } });
