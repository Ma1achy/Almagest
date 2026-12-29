/**
 * A black hole with its disc, marched along bent rays into a layer of its own over the part of the picture where gas can be: a texel a pixel as long as that part is
 * no wider than MOST, with up to RAYS_MOST rays each (kinds/black-hole/shaders/bent-host.wgsl). MOST is the one setting that bounds its cost. The body trace reads the layer at the hole's place among the balls (place
 * `ball`, before the trace could take a small hole with a wide disc for a point), so what is nearer covers it and it covers what is behind. Nothing here is made before the first hole comes; until the layer is ready the hole is an even
 * ball with the disc's far light.
 */
import { Table } from '../../engine/table';
import { computePipeline } from '../../engine/gpu/pipelines';
import { retire } from '../../engine/gpu/retired';
import { seconds, type Moment } from '../../universe/clock';
import discWgsl from './shaders/disc.wgsl?raw';
import fillWgsl from './shaders/fill.wgsl?raw';
import hostWgsl from './shaders/bent-host.wgsl?raw';
import kindWgsl from './shaders/kind.wgsl?raw';
import lensWgsl from '../../engine/light/lens/shaders/paths.wgsl?raw';
import skyWgsl from '../../engine/light/lens/shaders/sky.wgsl?raw';
import lookWgsl from './shaders/look.wgsl?raw';
import { LEAST_DISC_PX, type Bands, type BodyFrame } from '../../engine/body/frame';
import type { V3 } from '../../core/sunlight';
import type { PartLayer, StarBend, TracePart } from '../../engine/body/parts';
import { radiance } from '../../core/planck';
import { type BodyScene } from '../../engine/body/scene';
import type { DiscTables } from './core';
import { gravityM, hottest, makeTables, reachRg, type HoleDisc } from './index';
import { SUN_KG } from '../../universe/systems/record';
import { bentTo, Lenses } from '../../engine/light/lens/bend';
import { paths } from '../../engine/light/lens/paths';
import { RayTable } from '../../engine/light/lens/table';
import { HEAD, ROW, rowsWgsl } from './rows';
import { FEED_ROWS, feedRows, feedTime, TORN_STAR } from './feed';

/** Struct Hole of look.wgsl. */
export const HoleRows = new Table('HOLE', { unit: ['r', 'g', 'b', 'ball'], place: ['x', 'y', 'texel', 'km'], used: ['width', 'height', 'ready'] } as const);
/** Struct Bent of sky.wgsl. */
export const BentRows = new Table('BENT', { x: ['x', 'y', 'z', 'k'], y: ['x', 'y', 'z'], z: ['x', 'y', 'z'] } as const);
/** Struct View of bent-host.wgsl. */
export const HoleViewRows = new Table('HOLE_VIEW', {
  eye: ['x', 'y', 'z', 'width'], right: ['x', 'y', 'z', 'height'], up: ['x', 'y', 'z', 'pixel'], fwd: ['x', 'y', 'z', 'reach'], step: ['step', 'depth', 'row:u32', 'first:u32'], unit: ['r', 'g', 'b', 'rays'],
  frame: ['frame:u32', 'finest', 'x', 'y'],
} as const);
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });

/** Widths the layer is made in. The last is the most: a disc wider in the picture than that has wider texels. */
export const SIDES = [512, 1024, 1536] as const, MOST = SIDES[2];
/** The least width that holds so many pixels, and never less than the one there is: coming and going does not make it again and again. */
export const sideFor = (pixels: number, now = 0): number => Math.max(now, SIDES.find(s => s >= pixels) ?? MOST);
/** Cells of the stored gas: round the disc, outward, up; and its slices, of which one is made anew in each picture. */
export const CELLS = [512, 1024, 32] as const, SLICES = 32;
/** Rows of the layer in a pass: the wider, the fewer, so that none has more than 16384 texels. */
export const rowsFor = (side: number) => Math.floor(16384 / side / 4) * 4;
const HEATS = 2048, HEAT_FROM = 300, HEAT_SPAN = 1e6, PATHS = 256;
/** At rest the disc's gas is read whole, pattern and all, at every step; in motion from the store, coarser and cheaper. `on` false: always from the store. */
export const WHOLE = { on: true };
const how = (whole: boolean, fed = false) => `const HD_WHOLE = ${whole};\nconst HD_FED = ${fed};`;
export const fillCode = () => `${how(false)}\n${kindWgsl}\n${rowsWgsl}\n${discWgsl}\n${fillWgsl}`;
/** The march; with a sky to read by direction, also what the bent rays bring from behind. Light of the sky takes the place of what is drawn straight: the ray lets nothing more through. */
export const marchCode = (sky = '', whole: boolean = WHOLE.on, fed = false) => `${how(whole, fed)}\n${kindWgsl}\n${rowsWgsl}\n${discWgsl}\n${lensWgsl}\n${hostWgsl.replace('  // #sky\n', sky && '  if (!path.falls && T > 1e-3) { let s = sky_seen(path, d); I += T * s.xyz; T *= s.w; }\n')}${sky && `\n${skyWgsl}\n${sky}`}`;
/** A sky that can be read by direction (engine/volume/far-sky.ts). `code` declares its bindings, group 0 from SKY_FROM on, in the order of `bindings`, and `far_light(d)`. */
export interface SkyReader { code: string; bindings: () => GPUBindingResource[]; /** Changes with what is in it. */ stamp: () => string | number; /** Directions wanted, scene axes, and the width of a pixel, radians. None: no more. */ ask: (who: string, directions: V3[], radians: number) => void }
export const SKY_FROM = 14;
export const holePart: TracePart = { id: 'hole', module: lookWgsl, at: { ball: `if (hole.ready > 0.5 && f32(b.id) == hole.ball) {
  let seen = hole_look(id.xy);
  light += through * seen.light;
  if (dist == 0.0 && seen.through < 0.98) { dist = select(b.dist, seen.dist, seen.dist > 0.0); }
  through *= seen.through;
  continue;
}` } };

/** The eye and the picture's axes on the disc's own (right-handed), lengths in GM/c^2. `axes`: the disc's own as rows on the view's: right, down, back. */
export function eyeOf(centreKm: readonly number[], axes: readonly V3[], rgKm: number): { eye: V3; right: V3; up: V3; fwd: V3 } {
  // Right, up and back are right-handed in what one sees; the view's own axes, with down in the middle, are not.
  const e = axes.map(a => [a[0], -a[1], a[2]] as V3), on = (v: readonly number[]) => e.map(a => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as V3;
  return { eye: on([-centreKm[0]! / rgKm, centreKm[1]! / rgKm, -centreKm[2]! / rgKm]), right: on([1, 0, 0]), up: on([0, 1, 0]), fwd: on([0, 0, -1]) };
}
/** The distance the table of paths is made for, in steps of 2 %. Angles from the hole are changed by the rest, so that the disc grows without steps. */
export const tableDistance = (r: number) => Math.exp(Math.round(Math.log(r) / .02) * .02);
/** The part of the picture that can hold gas, pixels: a square about the hole, cut by the picture; `bent`: and out to that angle. Null: none of it. */
export function window(centreKm: readonly number[], reachKm: number, focal: number, width: number, height: number, bent = 0): { x: number; y: number; w: number; h: number } | null {
  const [x, y, z] = centreKm as V3, d = Math.hypot(x, y, z), all = { x: 0, y: 0, w: width, h: height };
  // Beside or inside the gas: the whole picture. Else a tenth more than its size, for the far side that bent light lifts.
  const half = Math.max(bent, d > 1.05 * reachKm ? 1.1 * reachKm / Math.sqrt(d * d - reachKm * reachKm) : Infinity);
  // A sky bent that widely is bent in every direction.
  if (half > 2 || bent > .5) return all;
  if (z > -.05 * d) return z > half * d ? null : all;
  // Off the middle of the flat picture things are drawn out.
  const r = half * focal * (d / -z) ** 2, cx = width / 2 - x / z * focal, cy = height / 2 - y / z * focal, x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), x1 = Math.min(width, Math.ceil(cx + r)), y1 = Math.min(height, Math.ceil(cy + r));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
/** What a hole at `centre` (km, view axes) does to single stars; null where it moves none in the picture by a pixel. */
export function starsMoved(centre: readonly number[], r: number, rays: RayTable, f: { focal: number; width: number; height: number }): StarBend | null {
  const [x, y, z] = centre as V3, d = Math.hypot(x, y, z), corner = Math.atan(Math.hypot(f.width, f.height) / 2 / f.focal), from = Math.acos(Math.max(-1, Math.min(1, -z / d)));
  const reach = Math.min(Math.PI, bentTo(r, 1 / f.focal)), aside = Math.max(0, from - corner);
  if (aside >= reach) return null;
  const inside = z < 0 && Math.abs(x / z) * f.focal <= f.width / 2 && Math.abs(y / z) * f.focal <= f.height / 2;
  // Every star moves away from the hole. With the hole in the picture none can come in over the edge; beside it, those can that stand between.
  return { holeKm: centre, rays, least: Math.cos(reach), past: inside ? 0 : Math.min(1.2, rays.moved(Math.max(aside, rays.edge), r)) };
}
/** The way forward when the eye stands `k` times as far: its angle from the hole shrinks as the hole does. */
export function turned(fwd: V3, eye: V3, k: number): V3 {
  const l = Math.hypot(...eye), to = eye.map(x => -x / l) as V3, c = fwd[0] * to[0] + fwd[1] * to[1] + fwd[2] * to[2], side = fwd.map((x, i) => x - c * to[i]!) as V3, s = Math.hypot(...side);
  if (s < 1e-9 || c <= 0) return fwd;
  const a = Math.atan2(s, c) / k;
  return to.map((x, i) => Math.cos(a) * x + Math.sin(a) * side[i]! / s) as V3;
}
const sum = (bands: Bands, c: number, T: number) => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(T, um, bands.z), 0);
/** ln of black body light by ln of temperature, 300 K to 3e8 K, nMgy per steradian. */
export function planckRows(bands: Bands): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * HEATS);
  for (let i = 0; i < HEATS; i++) for (let c = 0; c < 3; c++) out[4 * i + c] = Math.log(Math.max(sum(bands, c, HEAT_FROM * HEAT_SPAN ** (i / (HEATS - 1))), 1e-37));
  return out;
}
/** Bytes of a row of cells in the buffer a slice is made in. */
const stride = (level: number) => Math.ceil((CELLS[0] >> level) * 4 / 256) * 256;

interface Made { key: string; tables: DiscTables; rows: GPUBuffer; /** When each slice was made; null: never. */ at: (Moment | null)[] }
type Bound = GPUBuffer | GPUBindingResource;
export class HoleLayer implements PartLayer {
  readonly part = holePart;
  private readonly head: GPUBuffer; private readonly ages: GPUBuffer; private readonly heats: GPUBuffer; private readonly table: GPUBuffer; private readonly swept: GPUBuffer;
  private seen!: GPUTexture; private side = 0; private readonly strips: GPUBuffer[] = [];
  private store?: GPUTexture[]; private staging?: GPUBuffer[]; private sampler?: GPUSampler;
  /** What stands behind the hole, or null: it is then drawn straight, as without a hole. */
  sky: SkyReader | null = null;
  private readonly bent: GPUBuffer; private withSky: GPUComputePipeline | null = null; private wholeSky: GPUComputePipeline | null = null; /** The key of the last picture, and of the last one read whole. */ private asOf = ''; private wholeOf = ''; /** What `withSky` was made from: another sky makes another march. */ private skyCode = ''; private rays: RayTable | null = null; private asking = false; private skyMaking = false;
  private fill?: GPUComputePipeline; private march?: GPUComputePipeline; private marchWhole?: GPUComputePipeline; private asked = false; private failed = false;
  /** Slices of another moment are still in the picture, and the clock stands. */
  private uneven = false; private last: Moment | null = null;
  /** When each slice of the gas was made: for tests. */
  get moments(): readonly (Moment | null)[] { return this.made?.at ?? []; }
  private request = '';
  get holding() { return !this.failed && (!!this.making || this.asked && !this.march); }
  get count() { return Number(this.row >= 0); }
  private made: Made | null = null; private making = ''; private bandsOf = ''; private tableOf = 0; private next = 0; private shown = '';
  /** What encode() is to do for this picture. `rows` 0: the layer is still right. */
  private jobs: { slices: number[]; rows: number; width: number; view: Float32Array<ArrayBuffer>; whole: boolean } | null = null;

  /** Which sphere of the frame last written has its disc in the picture; -1: none, or it is still being made. */
  row = -1;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, buf = (label: string, size: number, usage = S) => device.createBuffer({ label, size, usage });
    this.head = buf('hole', 16 * HoleRows.rows, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST); this.ages = buf('hole slice ages', 4 * SLICES); this.heats = buf('hole heats', 16 * HEATS); this.table = buf('hole paths', 16 * PATHS * PATHS); this.swept = buf('hole path lengths', 4 * PATHS);
    this.bent = buf('hole sky', 16 * BentRows.rows, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.layer(SIDES[0]);
  }
  /** The old one lives until the picture in the making is sent, and the new one is marched whole in that same picture, before the trace reads it. */
  private layer(side: number): boolean {
    if (side === this.side) return false;
    retire(this.device, this.seen); this.side = side; this.shown = '';
    const make = (label: string, format: GPUTextureFormat) => this.device.createTexture({ label, format, size: [side, side], usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
    this.seen = make('hole light', 'rgba32uint');
    return true;
  }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.hole); }
  wanted(scene: BodyScene) { return HoleLayer.wanted(scene); }
  /** Still being made. */
  get waits() { return !this.failed && (this.uneven || WHOLE.on && !!this.asOf && this.wholeOf !== this.asOf || this.skyMaking || !!this.making || this.asked && !this.march); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 20, resource: { buffer: this.head } }, { binding: 21, resource: this.seen.createView() }]; }

  private fail(what: string, e: unknown): void { this.failed = true; console.error(`The black hole's disc cannot be drawn: ${what}.`, e); this.ready(); }
  private ask(): void {
    if (this.asked) return;
    this.asked = true; const fed = this.fed;
    const d = this.device, make = (label: string, code: string, entryPoint: string) => computePipeline(d, label, { label, layout: 'auto', compute: { module: d.createShaderModule({ label, code }), entryPoint } });
    void Promise.all([make('hole gas', fillCode(), 'store_fill'), make('hole march', marchCode('', false, fed), 'bent'), WHOLE.on ? make('hole march whole', marchCode('', true, fed), 'bent') : undefined]).then(([f, m, w]) => { if (fed !== this.fed) return; this.fill = f; this.march = m; this.marchWhole = w; this.ready(); }, (e: unknown) => { if (fed === this.fed && !this.gone) this.fail('its shaders', e); });
  }
  /** The march with this sky in it, once it is made; the one without goes on until then. */
  private skyReady(): boolean {
    if (!this.sky) return false;
    if (this.skyCode !== this.sky.code) {
      const mine = this.skyCode = this.sky.code, fed = this.fed; this.withSky = this.wholeSky = null; this.skyMaking = true;
      const make = (label: string, whole: boolean) => computePipeline(this.device, label, { label, layout: 'auto', compute: { module: this.device.createShaderModule({ label, code: marchCode(mine, whole, fed) }), entryPoint: 'bent' } });
      void Promise.all([make('hole march with sky', false), WHOLE.on ? make('hole march whole with sky', true) : null]).then(([p, w]) => { if (this.skyCode === mine && fed === this.fed) { this.withSky = p; this.wholeSky = w; } }, (e: unknown) => console.error('The sky behind the hole stays straight.', e)).finally(() => { if (this.skyCode === mine) this.skyMaking = false; this.ready(); });
    }
    return !!this.withSky;
  }
  /** Says which directions the picture will read: a coarse net over it, bent as the rays are. */
  private askFor(f: BodyFrame, axes: number[], e: ReturnType<typeof eyeOf>, massSun: number): void {
    const out: V3[] = [], g = gravityM(massSun), rays = new Lenses([{ id: 'hole', at: e.eye.map(x => -x * g) as V3, kg: massSun * SUN_KG, metric: { kind: 'hole' }, table: this.rays! }], 1 / f.focal);
    for (let j = 0; j <= 9; j++) for (let i = 0; i <= 16; i++) {
      const X = (i / 16 - .5) * f.width / f.focal, Y = (.5 - j / 9) * f.height / f.focal, w = rays.from(e.fwd.map((x, q) => x + X * e.right[q]! + Y * e.up[q]!) as V3);
      if (w) out.push([0, 1, 2].map(q => w[0] * axes[q]! + w[1] * axes[3 + q]! + w[2] * axes[6 + q]!) as V3);
    }
    this.sky!.ask('hole', out, 1 / f.focal); this.asking = true;
  }
  private tables(disc: HoleDisc): string {
    const key = JSON.stringify(disc);
    if (this.made?.key === key) { this.making = ''; return key; }
    if (this.making === key || this.failed) return key;
    this.making = key;
    void makeTables(disc).then(tables => {
      if (this.making !== key) { tables.free(); return; }
      this.making = '';
      const rows = this.device.createBuffer({ label: 'hole rows', size: 16 * (ROW.all + FEED_ROWS), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), o = tables.rows();
      o[HEAD.indexOf('contrast')] = 1; this.device.queue.writeBuffer(rows, 0, o as Float32Array<ArrayBuffer>); this.device.queue.writeBuffer(rows, 16 * ROW.law, tables.law() as Float32Array<ArrayBuffer>); if (disc.state === 'torn') this.device.queue.writeBuffer(rows, 16 * ROW.all, feedRows(TORN_STAR, disc.outerRg));
      if (this.made) { this.made.tables.free(); retire(this.device, this.made.rows); }
      this.made = { key, tables, rows, at: Array.from({ length: SLICES }, () => null) }; this.ready();
    }, (e: unknown) => {
      if (this.making === key) { this.making = ''; this.fail('its numbers', e); }
    });
    return key;
  }
  private room(): void {
    if (this.store) return;
    const d = this.device, [X, Y, Z] = CELLS;
    this.store = [0, 1].map(l => d.createTexture({ label: `hole gas ${l}`, dimension: '3d', format: 'rg16float', size: [X >> l, Y >> l, Z], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
    this.staging = [0, 1].map(l => d.createBuffer({ label: `hole slice ${l}`, size: stride(l) * (Y >> l) / SLICES * Z, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }));
    this.sampler = d.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' });
  }

  write(f: BodyFrame, bands: Bands, scene: BodyScene): boolean {
    this.jobs = null; this.starBend = null; this.row = -1;
    const q = this.device.queue, row = f.order.findIndex(s => s.hole), hole = f.order[row]?.hole, out = new Float32Array(4 * HoleRows.rows), none = () => { this.asOf = this.wholeOf = ''; q.writeBuffer(this.head, 0, out); if (this.asking) { this.asking = false; this.sky?.ask('hole', [], 0); } return false; };
    if (!hole) return none();
    // A stream that falls in is read at every step: its march is another program.
    const fed = hole.disc.state === 'torn'; if (fed !== this.fed) { this.fed = fed; this.asked = false; this.skyCode = ''; this.fill = this.march = this.marchWhole = undefined; this.withSky = this.wholeSky = null; }
    const request = JSON.stringify([scene.frame.id, hole.disc]);
    if (this.request !== request) {
      if (this.failed && !this.march) this.asked = false;
      this.request = request; this.failed = false;
    }
    this.ask();
    const bend = this.skyReady(), disc = hole.disc, key = this.tables(disc), made = this.made;
    if (made?.key !== key || !this.fill || !this.march) return none();
    const rgKm = gravityM(disc.massSun) / 1e3, centre = f.eyeKm[row]!, r = Math.hypot(...centre) / rgKm, w = window(centre, reachRg(disc) * rgKm, f.focal, f.width, f.height, bend ? bentTo(r, 1 / f.focal) : 0);
    if (r < 3) return none();
    const r0 = tableDistance(r), k = r0 / r;
    if (r0 !== this.tableOf) { this.tableOf = r0; const p = paths(r0, PATHS, PATHS / 2); this.rays = new RayTable(Float32Array.from(p.all), r0); q.writeBuffer(this.table, 0, p.table as Float32Array<ArrayBuffer>); q.writeBuffer(this.swept, 0, p.all as Float32Array<ArrayBuffer>); }
    this.starBend = starsMoved(centre, r, this.rays!, f);
    // Smaller than this it is a point with the disc's far light. The table of paths does not hold for an eye as near the horizon as 3.
    if (!w || reachRg(disc) / r * f.focal < LEAST_DISC_PX) return none();
    this.row = row;
    this.room();
    const bandKey = JSON.stringify(bands);
    if (bandKey !== this.bandsOf) { this.bandsOf = bandKey; q.writeBuffer(this.heats, 0, planckRows(bands)); }
    q.writeBuffer(made.rows, 16 * ROW.clocks, made.tables.clocks(scene.time) as Float32Array<ArrayBuffer>);
    if (fed) q.writeBuffer(made.rows, 16 * (ROW.all + 3), Float32Array.of(feedTime(TORN_STAR, seconds(scene.time), made.tables.unitS)));
    // Slices farther from this moment than the shortest life of a patch near the inner edge are all made now; else one a picture, in turn.
    const age = (i: number) => made.at[i] === null ? Infinity : seconds(scene.time - made.at[i]!) / made.tables.unitS, slices = Array.from({ length: SLICES }, (_, i) => i).filter(i => Math.abs(age(i)) > 21);
    if (!slices.length) { const old = Array.from({ length: SLICES }, (_, i) => (this.next + i) % SLICES).find(i => age(i) !== 0); if (old !== undefined) { slices.push(old); this.next = (old + 1) % SLICES; } }
    for (const i of slices) made.at[i] = scene.time;
    // With the clock stopped it draws on until all gas is of this moment: one moment is one picture, however it was reached.
    const mixed = made.at.some(t => t !== scene.time); this.uneven = mixed && scene.time === this.last; this.last = scene.time;
    // After this picture, not in the middle of it.
    if (mixed) queueMicrotask(this.ready);
    q.writeBuffer(this.ages, 0, Float32Array.from({ length: SLICES }, (_, i) => age(i)));

    const fresh = this.layer(sideFor(Math.max(w.w, w.h), this.side)), side = this.side, texel = Math.max(1, w.w / side, w.h / side), wide = Math.min(side, Math.ceil(w.w / texel)), high = Math.min(side, Math.ceil(w.h / texel)), e = eyeOf(centre, [0, 1, 2].map(i => f.view(hole.axes.slice(3 * i, 3 * i + 3))), rgKm);
    if (bend) { const a = hole.axes; q.writeBuffer(this.bent, 0, BentRows.patch({ x: { ...xyz(a.slice(0, 3)), k }, y: xyz(a.slice(3, 6)), z: xyz(a.slice(6, 9)) }).data); this.askFor(f, a, e, disc.massSun); }
    // The unit of the light in memory: a power of two over the hottest it can send.
    const units = [0, 1, 2].map(c => 2 ** (Math.ceil(Math.log2(Math.max(sum(bands, c, hottest(disc)), 1e-30))) - 15)), fwd = turned(e.fwd, e.eye, k);
    // Rays a texel: 0, by how far apart they land. The finest that shows: a quarter of GM/c^2, the bright inner edge and the thin ring.
    const v = HoleViewRows.patch({
      eye: { ...xyz(e.eye.map(x => x * k)), width: wide }, right: { ...xyz(e.right), height: high }, up: { ...xyz(e.up), pixel: texel / f.focal / k }, fwd: { ...xyz(fwd), reach: reachRg(disc) },
      step: { step: .35, depth: .15, row: 0, first: 0 }, unit: { ...rgb(units), rays: 0 }, frame: { frame: 0, finest: .25, x: (w.x + wide * texel / 2 - f.width / 2) / texel, y: -(w.y + high * texel / 2 - f.height / 2) / texel } }).data;
    HoleRows.writeSome({ unit: { ...rgb(units), ball: row }, place: { x: w.x, y: w.y, texel, km: rgKm / k }, used: { width: wide, height: high, ready: 1 } }, out); q.writeBuffer(this.head, 0, out);
    // Nothing moved: the layer is still right.
    const now = `${key} ${bandKey} ${scene.time} ${v.join()} ${bend ? this.sky!.stamp() : ''}`;
    // The same twice running is at rest: then the pattern itself, once. What moves is drawn from the store.
    const rest = WHOLE.on && now === this.asOf, done = rest && this.wholeOf === now;
    this.jobs = { slices, rows: done || !rest && now === this.shown && !slices.length ? 0 : high, width: wide, view: v, whole: rest }; this.shown = this.asOf = now;
    if (rest) this.wholeOf = now; else if (WHOLE.on) queueMicrotask(this.ready);
    return fresh;
  }
  /** New slices of gas and the march, before the trace that reads them. */
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const j = this.jobs, made = this.made, d = this.device, [X, Y, Z] = CELLS, ROWS = rowsFor(this.side);
    if (!j || !made || !this.fill || !this.march) return;
    const run = (p: GPUComputePipeline, label: string, bound: Record<number, Bound>, groups: [number, number, number]) => {
      const c = enc.beginComputePass({ label }); c.setPipeline(p);
      c.setBindGroup(0, d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(bound).map(([b, r]) => ({ binding: Number(b), resource: r instanceof GPUBuffer ? { buffer: r } : r })) }));
      c.dispatchWorkgroups(...groups); c.end();
    };
    for (const s of j.slices) {
      for (const l of [0, 1]) {
        const y = (Y >> l) / SLICES, words = d.createBuffer({ label: 'hole fill', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(words, 0, new Uint32Array([X >> l, Y >> l, Z, y, 0, s * y, stride(l) / 4, 0])); retire(d, words);
        run(this.fill, 'hole gas', { 0: made.rows, 8: words, 9: this.staging![l]! }, [Math.ceil((X >> l) / 4), Math.ceil(y / 4), Z / 4]);
        enc.copyBufferToTexture({ buffer: this.staging![l]!, bytesPerRow: stride(l), rowsPerImage: y }, { texture: this.store![l]!, origin: [0, s * y, 0] }, [X >> l, y, Z]);
      }
      between?.();
    }
    for (let y = 0; y < j.rows; y += ROWS) {
      const strip = this.strips[y / ROWS] ??= d.createBuffer({ label: 'hole strip', size: j.view.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), v = j.view.slice();
      new Uint32Array(v.buffer)[HoleViewRows.float('step', 'first')] = y; d.queue.writeBuffer(strip, 0, v);
      const sky = this.sky && this.withSky ? j.whole ? this.wholeSky ?? this.withSky : this.withSky : null;
      const behind: Record<number, Bound> = sky ? { 13: this.bent, ...Object.fromEntries(this.sky!.bindings().map((b, i) => [SKY_FROM + i, b])) } : {};
      run(sky ?? (j.whole ? this.marchWhole ?? this.march : this.march), /* a name of its own: it costs far more, and whoever paces the work learns by name */ j.whole ? 'hole march whole' : 'hole march', { ...behind, 0: made.rows, 1: this.store![0]!.createView(), 2: this.store![1]!.createView(), 3: this.sampler!, 4: this.table, 5: this.swept, 6: strip, 7: this.seen.createView(), 10: this.heats, 11: this.ages },
        [Math.ceil(j.width / 8), Math.ceil(Math.min(ROWS, j.rows - y) / 4), 1]);
      between?.();
    }
  }
  starBend: StarBend | null = null;
  private gone = false; /** A stream falls into the disc in the picture. */ private fed = false;
  destroy(): void {
    this.gone = true; this.making = '';
    this.made?.tables.free();
    for (const x of [this.bent, this.head, this.ages, this.heats, this.table, this.swept, this.seen, ...this.strips, ...this.store ?? [], ...this.staging ?? [], ...this.made ? [this.made.rows] : []]) x.destroy();
  }
}
