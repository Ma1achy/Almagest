/**
 * The small world in the body trace: a leaf or a drop near the eye, down to an atom or into a cell (src/kinds/small, docs/ports/port-inner-zoom.md). A part like rings: it stands first
 * on the ray, in the same light and bands, and all that comes after sees one more near thing. What a sheet shows comes as pages by size on the screen, made by the old makers in
 * the engine's workers; a view at rest gets a page of its own, as sharp as the screen. The inside of a cell and a bed of sand are walked ray by ray (small-live.ts) and gather light while the eye stands still.
 * Without such a thing in the scene there is none of this.
 */
import { Table } from '../table';
import type { Jobs } from '../jobs';
import type { Item } from '../kind';
import type { Part, Tree } from '../../kinds/tree/index';
import { stood, type Branch } from '../../kinds/small/branch';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { convert } from '../../core/frames';
import { CONES, EYE_WAVELENGTHS_UM } from '../../makers/galaxy/physics/cones';
import zWgsl from '../../kinds/small/z.wgsl?raw';
import cellWgsl from '../../kinds/small/cell.wgsl?raw';
import sandWgsl from '../../kinds/small/sand.wgsl?raw';
import hideWgsl from '../../kinds/small/hide.wgsl?raw';
import filmWgsl from '../../kinds/small/film.wgsl?raw';
import { NET } from '../../kinds/small/hide';
import smallWgsl from './shaders/small.wgsl?raw';
import { isRoom, type Pool, type RoomName } from '../../kinds/small/swarm';
import { LADDERS, ROD, STEP, beamsAt, ladderOf, keyPage, restPage, stepOf, weights, type Ladder, type Look, type Page } from '../../kinds/small/ladder';
import { bedFor, smallWork, type Laid, type MadePage } from '../../kinds/small/pages';
import { OLD_BED, sight, type Bed } from '../../kinds/small/sand';
import { onSheet, smallFrameId, type SmallThing } from '../../kinds/small/thing';
import { Live, type LiveKind } from './small-live';
import { SwarmLayer } from './small-swarm';
import { viewAxes, type Bands, type BodyFrame } from './frame';
import type { V3 } from '../../core/sunlight';
import type { PartLayer, TracePart } from './parts';
import type { BodyScene } from './scene';

/** Struct Small and struct SmallPage of small.wgsl; struct Crowd of cell.wgsl; struct Sand of sand.wgsl; struct Hide of hide.wgsl. */
export const SmallRows = new Table('SMALL', { plane: ['x', 'y', 'z', 'count'], move: ['ax', 'ay', 'bx', 'by'], middle: ['x', 'y', 'halfX', 'halfY'], from: ['x', 'y', 'height', 'near'], red: ['r', 'g', 'b', 'cell'], green: ['r', 'g', 'b', 'width'], blue: ['r', 'g', 'b', 'height'], open: ['cover', 'life', 'lift'] } as const);
export const PageRows = new Table('SMALL_PAGE', { turn: ['ax', 'ay', 'bx', 'by'], off: ['x', 'y', 'layer', 'width'], from: ['x', 'y', 'w', 'h'], gain: ['r', 'g', 'b'], shift: ['r', 'g', 'b', 'kind'], share: ['share', 'there', 'on', 'first'] } as const);
export const CrowdRows = new Table('CROWD', { eye: ['x', 'y', 'z', 'px'], right: ['x', 'y', 'z', 'focal'], down: ['x', 'y', 'z', 'lens'], back: ['x', 'y', 'z', 'sharp'], size: ['width:u32', 'height:u32', 'pass:u32', 'block:u32'], lo: ['x', 'y', 'z', 'cell'], n: ['x:u32', 'y:u32', 'z:u32', 'first:u32'], sun: ['x', 'y', 'z', 'field'] } as const);
export const SandRows = new Table('SAND', { ...CrowdRows.shape, axis: ['x', 'y', 'z', 'beams'], light: ['r', 'g', 'b', 'cos'], share: ['quartz', 'feldspar', 'scraps', 'shell'], rest: ['dark', 'list:u32'] } as const);
export const HideRows = new Table('HIDE', { ...CrowdRows.shape, film: ['key'] } as const);
const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
export const MOST_PAGES = 12;

/** The sheets' texture: layers 0 and 1 hold nine key pages each, 2 and 3 a page for the view at rest, 4 the picture walked ray by ray. */
export const SHEET = { width: 2048, height: 1536, layers: 5, tiles: 18, across: 3, rest: 2, live: 4 } as const;
/** Most pixels of a page made for a view at rest; the drop holds seven planes of light in memory while it is made. */
const REST_PIXELS: Readonly<Record<string, number>> = { pond: 1.6e6, felt: 3e5, charge: 1.2e6 }, REST_MOST = 3.1e6;
/** A view that has stood still this long gets its own page, s; a page comes in over so long. */
const REST_S = 0.35, COME_S = 0.35;
/** The picture of a cell: at most so wide, so many paths a pixel (the old picture had 40), and strips of 16 rows a frame, each with a place to cut the submit after it: 25,600 light paths at most between two. */
const CELL: LiveKind = { label: 'crowd', code: zWgsl + cellWgsl, light: 'crowd_light', show: 'crowd_show', sums: 1, wide: 1600, paths: 40, strips: 24, rows: 16, floats: 4 * CrowdRows.rows };
/** The bed of sand, as wide as the old film's (clip.py, light), its paths up to ten times a cell's in length: half the rows a strip. */
const BED: LiveKind = { label: 'sand', code: zWgsl + filmWgsl + sandWgsl, light: 'sand_light', levels: 'sand_levels', show: 'sand_show', sums: 2, wide: 1040, paths: 24, strips: 24, rows: 8, floats: 4 * SandRows.rows };
/** The hide of a Kiln: the old stills had 110 to 260 paths a pixel, of up to 26 corners. */
const HIDE: LiveKind = { label: 'hide', code: zWgsl + filmWgsl + hideWgsl, light: 'hide_light', levels: 'hide_levels', show: 'hide_show', sums: 1, wide: 1040, paths: 96, strips: 24, rows: 8, floats: 4 * HideRows.rows };
/** A thing is drawn from this near, m. */
const REACH_M = 40;

export const smallPart: TracePart = { id: 'small', module: smallWgsl, at: { begin: `let small_one = small_seen(p, id.xy);
if (small_one.cover > 0.0) {
  light += small_one.light;
  through *= 1.0 - small_one.cover;
  dist = small_one.far * len;
}` } };

/** What the picture covers of a thing's sheet, from the camera in double precision. */
export interface SheetView {
  look: Look; /** Height along the ray that stands for the middle, and its change along the picture's x and y. */ plane: V3; /** Change of place along the picture, times that height, in widths of the view. */ move: readonly [number, number, number, number];
  /** On the image plane, the ray that stands for the middle. */ from: readonly [number, number]; heightM: number; eye: V3; axes: readonly [V3, V3, V3];
}
/** `eye`, `axes` (right, down, back): on the sheet's axes. `a`, `b`: tangents of half the picture. Null where the sheet is not before the eye. */
export function sheetView(eye: V3, axes: readonly [V3, V3, V3], a: number, b: number, { half, middle }: Pick<Ladder, 'half' | 'middle'>): SheetView | null {
  const [R, D, B] = axes, h = eye[2], ray = (x: number, y: number): V3 => [R[0] * x + D[0] * y - B[0], R[1] * x + D[1] * y - B[1], R[2] * x + D[2] * y - B[2]], hits = (r: V3) => h * r[2] < 0;
  if (!h) return null;
  let from: [number, number] = [0, 0], m = ray(0, 0); const at = (r: V3) => [eye[0] - h * r[0] / r[2], eye[1] - h * r[1] / r[2]] as const, inside = (p: readonly [number, number]) => Math.abs(p[0] - middle[0]) < 1.5 * half[0] && Math.abs(p[1] - middle[1]) < 1.5 * half[1];
  if (!hits(m) || !inside(at(m))) {
    // The middle of the picture misses it: the ray to the sheet's own middle stands in.
    const v = [0, 1, 2].map(i => -(axes[i]![0] * (eye[0] - middle[0]) + axes[i]![1] * (eye[1] - middle[1]) + axes[i]![2] * eye[2]));
    if (!(v[2]! < 0)) return null;
    from = [-v[0]! / v[2]!, -v[1]! / v[2]!]; m = ray(...from);
    if (!hits(m)) return null;
  }
  const [x, y] = at(m), step = (q: V3) => [-h * (q[0] * m[2] - m[0] * q[2]) / m[2], -h * (q[1] * m[2] - m[1] * q[2]) / m[2]] as const, u = step(R), v = step(D), place = (px: number, py: number): [number, number] | null => { const p = px - from[0], q = py - from[1], z = m[2] + R[2] * p + D[2] * q; return z * m[2] > 1e-6 * m[2] * m[2] ? [(u[0] * p + v[0] * q) / z, (u[1] * p + v[1] * q) / z] : null; };
  // Past the sheet's edge nothing is asked of a page.
  const reach = 1.05 * Math.hypot(half[0], half[1]) + Math.hypot(x - middle[0], y - middle[1]), corners = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, q]) => { const c = place(p!, q!), l = c ? Math.hypot(...c) : Infinity; if (c && l <= reach) return c; const r = ray(p!, q!), flat = Math.hypot(r[0], r[1]) || 1; return c ? [c[0] * reach / l, c[1] * reach / l] as [number, number] : [r[0] / flat * reach, r[1] / flat * reach] as [number, number]; });
  const field = 2 * a * Math.hypot(...step(R)) / Math.abs(m[2]), S = field;
  return { look: { x, y, corners, field }, plane: [m[2], R[2], D[2]], move: [u[0] / S, u[1] / S, v[0] / S, v[1] / S], from, heightM: Math.abs(h), eye, axes };
}

/** The lights a screen makes its colours of, by their dominant wavelengths, um: the pages were made to be looked at on one. */
/** A screen's red, green and blue as CIE XYZ (IEC 61966-2-1). */
const XYZ = [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]] as const;
const SCREEN = [0.6114, 0.5491, 0.4643] as const, LAM = [0.61, 0.55, 0.465] as const;
/**
 * What each band gets from a page's red, green and blue, white giving 1. Bands may overlap, as the eye's cones do: a page is then three lines of light, each as strong as makes the three
 * together white to every band, so that the camera finds the page's own colour again. Where the lines cannot do that (infrared, radio, one narrow band) a band goes by the nearest of the makers' three wavelengths.
 */
export function pageBands(bands: Bands): number[][] {
  // The eye's cones come to the body pass as one wavelength each. What a cone gets of a screen's red, green and blue is known, and nothing of the page's colour is lost.
  if (bands.channels.every((c, i) => c.length === 1 && Math.abs(c[0]![0] - EYE_WAVELENGTHS_UM[i]!) < 1e-4)) return CONES.map(r => { const v = [0, 1, 2].map(p => r[0]! * XYZ[0]![p]! + r[1]! * XYZ[1]![p]! + r[2]! * XYZ[2]![p]!), all = v[0]! + v[1]! + v[2]!; return v.map(x => x / all); });
  const near = bands.channels.map(c => { const all = c.reduce((a, [, x]) => a + x, 0) || 1; return c.reduce((a, [um, x]) => {
    const l = um / (1 + bands.z), [r, g, b] = LAM, q = l >= r ? [1, 0, 0] : l <= b ? [0, 0, 1] : l > g ? [(l - g) / (r - g), (r - l) / (r - g), 0] : [0, (l - b) / (g - b), (g - l) / (g - b)];
    return a.map((v, i) => v + x / all * q[i]!);
  }, [0, 0, 0]); });
  // How much of a line a band takes: its weights as a curve over wavelength.
  const curve = bands.channels.map(c => { const all = c.reduce((a, [, x]) => a + x, 0) || 1, wide = Math.max(0.02, ...c.slice(1).map(([um], i) => Math.abs(um - c[i]![0]) / (1 + bands.z))); return SCREEN.map(l => c.reduce((a, [um, x]) => a + x / all * Math.max(0, 1 - Math.abs(um / (1 + bands.z) - l) / wide), 0)); });
  const det = (m: readonly (readonly number[])[]) => m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!), D = det(curve), top = Math.max(...curve.flat());
  if (!(Math.abs(D) > 1e-4 * top ** 3)) return near;
  const power = [0, 1, 2].map(p => det(curve.map(r => r.map((v, i) => i === p ? 1 : v))) / D);
  return power.every(x => x > 0) ? curve.map(r => r.map((v, p) => v * power[p]!)) : near;
}

interface Held { page: Page; tone: Float32Array; slot: number; came: number; used: number }
/** What the shader is told of the pages of one picture, and what is lacking for it. */
export interface Shown { page: Page; kind: 0 | 1 | 2; share: number; first: boolean; on: number; gain: V3; shift: V3 }
const nameOf = (p: Page) => JSON.stringify(p);
/** clip.py, frames: a key and the next narrower one are brought to one tone, going from the wider one's to the narrower one's. */
export function toned(outer: ArrayLike<number>, inner: ArrayLike<number>, on: number): [gainO: V3, shiftO: V3, gainI: V3, shiftI: V3] {
  const e = on * on * (3 - 2 * on), out: [number[], number[], number[], number[]] = [[], [], [], []];
  for (let b = 0; b < 3; b++) { const mo = outer[6 + b]!, so = outer[9 + b]! + 1.5, mi = inner[b]!, si = inner[3 + b]! + 1.5, mt = mo + (mi - mo) * e, st = so ** (1 - e) * si ** e, lim = (x: number) => Math.min(2.5, Math.max(0.4, x)), go = lim(st / so), gi = lim(st / si); out[0].push(go); out[1].push((mt - mo * go) / 255); out[2].push(gi); out[3].push((mt - mi * gi) / 255); }
  return out as unknown as [V3, V3, V3, V3];
}
const ONE: V3 = [1, 1, 1], NONE: V3 = [0, 0, 0];

export class SmallLayer implements PartLayer {
  readonly part = smallPart;
  private readonly data: GPUBuffer; private sheets: GPUTexture; private readonly held = new Map<string, Held>(); private readonly free: number[] = Array.from({ length: SHEET.tiles }, (_, i) => i);
  /** The pages of their own that the present view asks for, by stage. */
  private readonly own = new Map<string, Page>();
  private readonly rests: (Held | null)[] = [null, null];
  private clock = 0; private still = 0; private lastLook = ''; private frame = 0; private lacking = false; private timing = false; private told = true; private deaf?: () => void; private queue: Jobs | null = null;
  private crowd: Live | null = null; private room: Float32Array | null = null;
  private swarm: SwarmLayer | null = null;
  private hide: Live | null = null; private lies: Float32Array | null = null;
  private sand: Live | null = null; private laid: { bed: string; field: number; shape: Float32Array; came: number } | null = null;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void, private readonly jobs: () => Jobs, /** Puts the leaf's tree on its ground, where there is anybody to draw it. */ private readonly plant?: (ground: string, tree: Item<Tree, Part>) => void) {
    this.data = device.createBuffer({ label: 'small world', size: 16 * (SmallRows.rows + MOST_PAGES * PageRows.rows), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.sheets = device.createTexture({ label: 'small world, sheets', format: 'rgba8unorm', size: [SHEET.width, SHEET.height, SHEET.layers], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.STORAGE_BINDING });
  }
  /** Set by tools: false for the pictures of a flight, where no view stands still long enough for a page of its own. */
  static stills = true;
  static wanted(scene: BodyScene) { return !!scene.small?.length; }
  wanted(scene: BodyScene) { return SmallLayer.wanted(scene); }
  /** Pages or paths of light are still to come. */
  get waits() { return this.lacking; }
  entries(): GPUBindGroupEntry[] { return [{ binding: 29, resource: { buffer: this.data } }, { binding: 30, resource: this.sheets.createView({ dimension: '2d-array' }) }]; }

  write(f: BodyFrame, bands: Bands, scene: BodyScene, from: { camera: CameraState; frames: FlightFrames; seconds?: number }): void {
    const cut = !Number.isFinite(from.seconds ?? 0), dt = Math.min(Math.max(from.seconds ?? 0, 0), 0.1), now = this.clock += dt; this.frame++;
    this.lacking = this.timing = false; this.crowd?.rest(); this.sand?.rest(); this.hide?.rest(); this.swarm?.rest();
    const best = this.nearest(scene, from, f), out = new Float32Array(this.data.size / 4);
    if (best) {
      const { thing, view } = best, l = ladderOf(thing), w = this.weightsOf(l, view), look = view.look, sign = [look.x, look.y, look.field, ...look.corners.flat()].map(x => (x / look.field).toFixed(4)).join() + look.field.toPrecision(5) + f.width;
      this.still = sign === this.lastLook ? this.still + dt : cut ? REST_S : 0; if (sign !== this.lastLook) this.own.clear();
      this.lastLook = sign;
      this.take(now, cut); this.grow(thing, best.ground, from.frames);
      const shown = this.plan(l, w, look, f, now), live = l.stages.findIndex(s => s.live), cw = live < 0 ? 0 : w[live]!, kind = l.stages[live]?.id, open = this.opened(l, look.field, now, cut);
      const from2 = SmallRows.rows, sheetAt = (h: Held, rest: number) => rest ? { layer: SHEET.rest + h.slot, x: 0, y: 0 } : { layer: Math.floor(h.slot / 9), x: h.slot % SHEET.across * 640 / SHEET.width, y: Math.floor(h.slot % 9 / SHEET.across) * 480 / SHEET.height };
      // Its bed takes some seconds to lay: asked for while one comes down to it.
      if (thing.id === 'sand' && !open) this.bedUnder(thing.bed ?? OLD_BED, 1e6 * l.opens![0], 10);
      // Before the shares are told: whether there is a picture walked ray by ray.
      const size = cw > 0.004 && open > 0 ? kind === 'bed' ? this.grains(l, view, cw, f) : kind === 'hide' ? this.skin(view, cw, f) : this.cell(view, cw, f) : null, walked = kind === 'bed' ? this.sand : kind === 'hide' ? this.hide : this.crowd;
      const swim = size || !shown.length ? null : this.swimmers(scene, l, w, view, f, now, cut), layer4 = size ?? swim?.size;
      const parts = shown.map(s => { const rest = s.kind === 2, h = (rest ? this.rests.find(r => r && nameOf(r.page) === nameOf(s.page)) : this.held.get(nameOf(s.page)))!; h.used = this.frame; return { s, h, at: sheetAt(h, Number(rest)) }; });
      const total = parts.reduce((a, p) => a + (p.s.first ? p.s.share : 0), 0) + cw * Number(!!size && !!walked?.any);
      parts.forEach(({ s, h, at }, i) => {
        const p = s.page, c = Math.cos(p.turn), n = Math.sin(p.turn), S = look.field, k = S / p.field, tall = p.w / p.h, x = look.x - p.x, y = look.y - p.y;
        PageRows.write({ turn: { ax: c * k, ay: n * k, bx: n * k * tall, by: -c * k * tall }, off: { x: (x * c + y * n) / p.field, y: -(y * c - x * n) / p.field * tall, layer: at.layer, width: p.w }, from: { x: at.x, y: at.y, w: p.w / SHEET.width, h: p.h / SHEET.height },
          gain: rgb(s.gain), shift: { ...rgb(s.shift), kind: s.kind }, share: { share: s.share / Math.max(total, 1e-6), there: cut ? 1 : Math.min(1, (now - h.came) / COME_S), on: s.on, first: Number(s.first) } }, out, from2 + i * PageRows.rows);
        if (!cut && now - h.came < COME_S) this.ready();
      });
      const lights = this.white(f, bands, l, w, best, look.field), wide = look.field;
      // While pages are few their shares are raised to fill the picture; the first one still comes in softly.
      SmallRows.writeSome({ plane: { ...xyz(view.plane), count: total > 0 ? parts.length : 0 }, move: { ax: view.move[0], ay: view.move[1], bx: view.move[2], by: view.move[3] }, middle: { x: (look.x - l.middle[0]) / wide, y: (look.y - l.middle[1]) / wide, halfX: l.half[0] / wide, halfY: l.half[1] / wide },
        from: { x: view.from[0], y: view.from[1], height: -view.eye[2] / 1e3, near: Math.min(1, Math.max(0, (0.32 - wide) / 0.18)) }, red: { ...rgb(lights[0]!), cell: size && walked?.any ? cw / Math.max(total, 1e-6) : 0 }, green: { ...rgb(lights[1]!), width: layer4 ? layer4[0] / SHEET.width : 1 }, blue: { ...rgb(lights[2]!), height: layer4 ? layer4[1] / SHEET.height : 1 }, open: { cover: open, life: Number(!!this.swarm?.any), lift: swim?.lift ?? 1 } }, out);
      // Work under way tells of itself when it is done; only a view that has not stood still long enough must be looked at again.
      if (this.timing) this.ready();
    }
    this.device.queue.writeBuffer(this.data, 0, out);
    this.queue?.begin(smallWork);
    if (this.told !== !this.lacking) Object.assign(globalThis, { __smallReady: this.told = !this.lacking });
  }

  private branch: Branch | null = null; private oak: { at: string; item: Item<Tree, Part> } | null = null;
  /** The tree that the leaf hangs from. It waits until the height of the land is known. */
  private grow(thing: SmallThing, ground: string, frames: FlightFrames): void {
    const solid = frames.solid?.find(s => s.ground.id === ground), frame = frames.known.find(k => k.id === smallFrameId(ground, thing));
    if (!this.plant || thing.id !== 'leaf' || !frame || !solid?.height || solid.waits) return;
    if (!this.branch) { this.asks().ask(smallWork, 'tree', { highM: thing.aboveM }, 1); return; }
    const at = JSON.stringify([ground, frame.offset]), unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as unknown as V3; };
    // The same tree again and again: whoever stands it knows whether it stands.
    if (at !== this.oak?.at) this.oak = { at, item: stood(this.branch, ground, [...frame.offset], [...unit(thing.front)] as [number, number, number], [...unit(thing.up)] as [number, number, number]) };
    this.plant(ground, this.oak.item);
  }
  /** Deep inside a cell its picture is all there is, however the eye turns. */
  private weightsOf(l: Ladder, v: SheetView): number[] { const live = l.stages.findIndex(s => s.live && !s.down); return live >= 0 && Math.hypot(...v.eye) < 2e-7 ? l.stages.map((_, i) => Number(i === live)) : weights(l, v.look.field); }
  private nearest(scene: BodyScene, from: { camera: CameraState; frames: FlightFrames }, f: BodyFrame): { thing: SmallThing; view: SheetView; ground: string } | null {
    let best: { thing: SmallThing; view: SheetView; ground: string } | null = null, least = REACH_M;
    for (const thing of scene.small ?? []) {
      const ground = `${scene.frame.id}/${thing.on}/ground`, frame = from.frames.known.find(k => k.id === smallFrameId(ground, thing));
      if (!frame) continue;
      const eye = onSheet(convert(cameraPlace(from.camera, from.frames), frame).offset), far = Math.hypot(...eye);
      if (far >= least) continue;
      const axes = viewAxes(from.camera, from.frames, frame).map(v => onSheet(v)) as unknown as [V3, V3, V3], view = sheetView(eye, axes, f.width / 2 / f.focal, f.height / 2 / f.focal, ladderOf(thing));
      if (view) { best = { thing, view, ground }; least = far; }
    }
    return best;
  }

  private asks(): Jobs { if (!this.queue) { this.queue = this.jobs(); this.deaf = this.queue.onDone(this.ready); } return this.queue; }
  private ask(p: Page, priority: number): void {
    this.asks().ask(smallWork, 'page', p, priority);
  }
  private take(now: number, cut: boolean): void {
    for (const { key, made } of this.queue?.take<MadePage | object>(smallWork, 2 ** 25) ?? []) {
      if (key.startsWith('small|tree|')) { this.branch = made as Branch; continue; }
      if (key.startsWith('small|seats|')) { const m = made as ReturnType<typeof smallWork.jobs.seats.run>; this.room = m.shape; this.crowd?.fill('1', [m.people, m.balls, m.grid]); continue; }
      if (key.startsWith('small|hide|')) { const m = made as ReturnType<typeof smallWork.jobs.hide.run>; this.lies = m.shape; this.hide?.fill('1', [m.pores, m.ids, m.grid]); continue; }
      if (key.startsWith('small|bed|')) { const { bed, field } = JSON.parse(key.slice('small|bed|'.length)) as { bed: Bed; field: number }, m = made as Laid, name = JSON.stringify(bed); this.laid = { bed: name, field, shape: m.shape, came: this.laid?.bed === name ? this.laid.came : now }; this.sand?.fill(name + field, [m.grains, m.ids, m.grid]); continue; }
      if (key.startsWith('small|swarm|')) { const { room, px } = JSON.parse(key.slice('small|swarm|'.length)) as { room: RoomName; px: number }; this.swarm?.take(room, px, made as Pool, cut ? -Infinity : now); continue; }
      const page = JSON.parse(key.slice('small|page|'.length)) as Page, { rgba, tone } = made as MadePage, came = cut ? -Infinity : now, rest = !this.keys.has(nameOf(page));
      let origin: [number, number, number], slot: number;
      if (rest) { slot = this.rests[0] && (!this.rests[1] || this.rests[1].used < this.rests[0].used) ? 1 : 0; this.rests[slot] = { page, tone, slot, came, used: this.frame }; origin = [0, 0, SHEET.rest + slot]; }
      else {
        if (!this.free.length) { const [old, h] = [...this.held].reduce((a, b) => b[1].used < a[1].used ? b : a); this.held.delete(old); this.free.push(h.slot); }
        slot = this.free.pop()!; this.held.set(nameOf(page), { page, tone, slot, came, used: this.frame }); origin = [slot % 3 * 640, Math.floor(slot % 9 / 3) * 480, Math.floor(slot / 9)];
      }
      this.device.queue.writeTexture({ texture: this.sheets, origin }, rgba, { bytesPerRow: 4 * page.w, rowsPerImage: page.h }, [page.w, page.h]);
    }
  }
  /** Names of key pages ever asked for: a page of the same size may also be a view's own. */
  private readonly keys = new Set<string>();

  /** The pages of this picture, from what is there; asks for the rest, the most wanted first. */
  private plan(l: Ladder, w: readonly number[], look: Look, f: BodyFrame, now: number): Shown[] {
    const out: Shown[] = [], key = (s: number, k: number) => { const p = keyPage(l, l.stages[s]!, k, look); return { p, had: this.held.get(nameOf(p)) }; }, want = (p: Page, priority: number) => { this.keys.add(nameOf(p)); this.ask(p, priority); };
    l.stages.forEach((s, i) => {
      if (s.live || w[i]! < 0.004) return;
      const { k, on } = stepOf(l, s, look), deepest = Math.log(l.widest / l.least) / Math.log(STEP);
      let at = k, outer = key(i, k);
      if (!outer.had) { this.lacking = true; want(outer.p, 100 * w[i]!); }
      // Until it is there a wider one stands in.
      while (!outer.had && at > Math.max(0, k - 9)) outer = key(i, --at);
      if (outer.had) {
        const inner = at === k && k + 1 <= deepest ? key(i, k + 1) : null;
        if (inner && !inner.had && on > 0.02) { this.lacking = true; want(inner.p, 50 * w[i]!); }
        const t = inner?.had ? toned(outer.had.tone, inner.had.tone, on) : null;
        out.push({ page: outer.p, kind: 0, share: w[i]!, first: true, on, gain: t?.[0] ?? ONE, shift: t?.[1] ?? NONE });
        if (inner?.had && on > 0) out.push({ page: inner.p, kind: 1, share: w[i]!, first: false, on, gain: t![2], shift: t![3] });
      }
      if (!SmallLayer.stills) return;
      const rest = this.own.get(s.id) ?? restPage(l, s, look, f.width, REST_PIXELS[s.id] ?? REST_MOST); this.own.set(s.id, rest);
      // On a small screen it may be a key page itself.
      if (this.keys.has(nameOf(rest))) return;
      const own = this.rests.find(r => r && nameOf(r.page) === nameOf(rest));
      if (own) out.push({ page: rest, kind: 2, share: w[i]!, first: !outer.had, on: 0, gain: ONE, shift: NONE });
      else if (rest.w > 1 && rest.h > 1) { this.lacking = true; if (this.still >= REST_S) this.ask(rest, 10 * w[i]!); else this.timing = true; }
    });
    // The road ahead: the next steps inward, for whoever goes on.
    for (let n = 1; n <= 5; n++) {
      const field = look.field / STEP ** n, W = weights(l, field), aside = { ...look, field, corners: look.corners.map(([a, b]) => [a / STEP ** n, b / STEP ** n] as const) };
      if (field < l.least) break;
      l.stages.forEach((s, i) => { if (s.live || W[i]! < 0.004) return; const p = keyPage(l, s, stepOf(l, s, aside).k, aside); if (!this.held.has(nameOf(p))) want(p, 5 - 0.5 * n); });
    }
    void now;
    return out.slice(0, MOST_PAGES);
  }

  /** Light of a white page in each band, for its red, green and blue: a white sheet in the sun that shines there. A page tells of three wavelengths; a band goes by the nearest of them. */
  private white(f: BodyFrame, bands: Bands, l: Ladder, w: readonly number[], best: { thing: SmallThing; ground: string }, field: number): [V3, V3, V3] {
    const row = f.order.findIndex(b => b.id === best.thing.on), n = f.order.length, AU_KM = 149597870.7; let sum: number[] = [0, 0, 0], rise = -1;
    f.sourceRow.forEach((s, k) => { const o = 4 * (row * n + s), d = Math.hypot(f.pairs[o]!, f.pairs[o + 1]!, f.pairs[o + 2]!) || 1; for (let b = 0; b < 3; b++) sum[b]! += f.sources[8 * k + b]! / (d / AU_KM) ** 2 / Math.PI; const c = f.eyeKm[row]!, r = Math.hypot(...c) || 1; rise = Math.max(rise, -(f.pairs[o]! * c[0] + f.pairs[o + 1]! * c[1] + f.pairs[o + 2]! * c[2]) / d / r); });
    // An instrument has its own lamp; a leaf in the open has the sun's light, and none by night.
    const open = l.stages.reduce((a, s, i) => a + (s.lamp === false ? w[i]! * (l.id === 'sand' ? 1 - beamsAt(field) : 1) : 0), 0), day = 1 - open * (1 - Math.min(1, Math.max(0.002, (rise + 0.05) / 0.12)));
    sum = sum.map(x => x * day);
    const M = pageBands(bands);
    return [0, 1, 2].map(p => [0, 1, 2].map(b => M[b]![p]! * sum[b]!) as unknown as V3) as unknown as [V3, V3, V3];
  }

  /** How much of what lies in the ground is seen: it opens as one comes near, softly also when its bed is laid only then. */
  private opened(l: Ladder, field: number, now: number, cut: boolean): number {
    if (!l.opens) return 1;
    const [from, to] = l.opens, t = Math.min(1, Math.max(0, Math.log(from / field) / Math.log(from / to))), came = this.laid && !cut ? Math.min(1, (now - this.laid.came) / COME_S) : 1; if (came < 1) this.ready();
    return t * t * (3 - 2 * t) * (field > 1e-4 ? came : 1);
  }
  /** Those that swim in the drop, over its pages: where they are at this moment of the clock. */
  private swimmers(scene: BodyScene, l: Ladder, w: readonly number[], view: SheetView, f: BodyFrame, now: number, cut: boolean) {
    const { look, eye } = view, rooms = l.stages.flatMap((s, i) => isRoom(s.id) && w[i]! > 0.004 ? [{ room: s.id, share: w[i]!, x: look.x * 1e6 + s.at[0], y: look.y * 1e6 + s.at[1] }] : []); if (!rooms.length) return null;
    const swarm = this.swarm ??= new SwarmLayer(this.device, this.sheets, SHEET.live, this.ready, { pond: ROD });
    const seen = swarm.see(scene.time, rooms, { field: look.field * 1e6, reach: 1e6 * Math.min(Math.max(...look.corners.map(c => Math.hypot(...c))), 3 * Math.hypot(...l.half)), a: f.width / 2 / f.focal, b: f.height / 2 / f.focal, eye: [(eye[0] - look.x) / look.field, (eye[1] - look.y) / look.field, eye[2] / look.field], axes: view.axes },
      f, [SHEET.width, SHEET.height], now, cut ? 0 : COME_S, (room, px) => this.asks().ask(smallWork, 'swarm', { room, px }, 60));
    if (seen.waits) this.lacking = true;
    return seen;
  }
  private cell(view: SheetView, w: number, f: BodyFrame): [number, number] {
    const crowd = this.crowd ??= new Live(this.device, this.sheets, SHEET.live, CELL, this.ready), shape = this.room;
    if (!crowd.holds) { this.asks().ask(smallWork, 'seats', { seed: 1 }, 100 * w); }
    const turn = LADDERS.pond.stages.find(s => s.live)!.turn, c = Math.cos(turn), n = Math.sin(turn), nm = (v: V3, k: number): V3 => [(v[0] * c + v[1] * n) * k, (v[1] * c - v[0] * n) * k, v[2] * k];
    // `eye`, nm, and `axes` on the room's own. Sharp at the height the old picture was, 8 nm under the top of the room; the lens as wide against that way as there.
    const eye = nm(view.eye, 1e9), axes = view.axes.map(a => nm(a, 1)) as unknown as [V3, V3, V3], back = axes[2], sharp = back[2] > 0.05 ? Math.max(4, Math.min(400, (eye[2] + 8) / back[2])) : 60;
    const size = crowd.see(JSON.stringify([eye.map(x => x.toPrecision(7)), axes.map(a => a.map(x => x.toFixed(6))), f.focal / f.width]), f, SHEET.height, ({ size, pass, block, first }) => { const focal = f.focal * size[0] / f.width; return CrowdRows.write({ eye: { ...xyz(eye), px: sharp / focal }, right: { ...xyz(axes[0]), focal }, down: { ...xyz(axes[1]), lens: 0.016 * 130 * sharp / 264.8 }, back: { ...xyz(back), sharp },
      size: { width: size[0], height: size[1], pass, block }, lo: { x: shape![0]!, y: shape![1]!, z: shape![2]!, cell: shape![3]! }, n: { x: shape![4]!, y: shape![5]!, z: shape![6]!, first }, sun: { x: -0.6335, y: 0.562, z: 0.5313, field: 130 } }); });
    if (crowd.waits) this.lacking = true;
    return size;
  }
  /** The bed that is laid, or none; asks for what this view lacks. */
  private bedUnder(bed: Bed, um: number, priority: number): typeof this.laid {
    const need = bedFor(um), had = this.laid?.bed === JSON.stringify(bed) ? this.laid : null;
    if (!had || had.field < need) { this.lacking = true; this.asks().ask(smallWork, 'bed', { bed, field: need }, priority); }
    return had;
  }
  /** The bed of sand about the view. A bed laid for a wider view serves a narrower one; one of another sand serves none. */
  private grains(l: Ladder, view: SheetView, w: number, f: BodyFrame): [number, number] | null {
    const sand = this.sand ??= new Live(this.device, this.sheets, SHEET.live, BED, this.ready), bed = l.bed ?? OLD_BED, um = view.look.field * 1e6, had = this.bedUnder(bed, um, 100 * w);
    if (!had) return null;
    // From the sheet's axes to the bed's own; its light stands as in the old film (clip.py, light), and the lens is as wide against the picture.
    const s = had.shape, axis: V3 = [s[8]!, s[9]!, s[10]!], g = sight({ axis, field: um }, 1, { film: true }), at = (v: V3, k: number): V3 => [0, 1, 2].map(i => (g.right[i]! * v[0] + g.up[i]! * v[1] + g.back[i]! * v[2]) * k) as unknown as V3, eye = at(view.eye, 1e6), axes = view.axes.map(a => at(a, 1)) as unknown as [V3, V3, V3];
    const far = view.axes[2][2], sharp = far > 0.05 ? view.eye[2] * 1e6 / far : view.heightM * 1e6, wide = Math.min(1, Math.max(0, Math.log(2.8e4 / um) / Math.log(2))), sum = bed.share.map((_, i) => bed.share.slice(0, i + 1).reduce((a, x) => a + x, 0));
    const size = sand.see(JSON.stringify([eye.map(x => x.toPrecision(7)), axes.map(a => a.map(x => x.toFixed(6))), f.focal / f.width]), f, SHEET.height, ({ size, pass, block, first }) => { const focal = f.focal * size[0] / f.width; return SandRows.write({ eye: { ...xyz(eye), px: sharp / focal }, right: { ...xyz(axes[0]), focal }, down: { ...xyz(axes[1]), lens: 0.02 * um * wide }, back: { ...xyz(axes[2]), sharp },
      size: { width: size[0], height: size[1], pass, block }, lo: { x: s[0]!, y: s[1]!, z: s[2]!, cell: s[3]! }, n: { x: s[4]!, y: s[5]!, z: s[6]!, first }, sun: { ...xyz(g.sun), field: um }, axis: { ...xyz(axis), beams: beamsAt(view.look.field) }, light: { ...rgb(g.sunCol), cos: g.sunCos },
      share: { quartz: sum[0]!, feldspar: sum[1]!, scraps: sum[2]!, shell: sum[3]! }, rest: { dark: sum[4]!, list: s[7]! } }); });
    if (sand.waits) this.lacking = true;
    return size;
  }
  /** The hide about a pore. Its light, its film and the opening of its lens are those of the old stills (alien.py, stages). */
  private skin(view: SheetView, w: number, f: BodyFrame): [number, number] | null {
    const hide = this.hide ??= new Live(this.device, this.sheets, SHEET.live, HIDE, this.ready), s = this.lies; if (!hide.holds) { this.lacking = true; this.asks().ask(smallWork, 'hide', {}, 100 * w); } if (!s) return null;
    const mm = view.look.field * 1e3, at = (v: V3, k: number): V3 => [0, 1, 2].map(i => (s[3 + i]! * v[0] + s[6 + i]! * v[1] + s[9 + i]! * v[2]) * k) as unknown as V3, stand = at(view.eye, 1e3), eye = stand.map((x, i) => x + s[i]!) as unknown as V3, axes = view.axes.map(a => at(a, 1)) as unknown as [V3, V3, V3];
    const far = view.axes[2][2], sharp = far > 0.05 ? view.eye[2] * 1e3 / far : view.heightM * 1e3, wide = Math.min(1, Math.max(0, Math.log(mm / 15) / Math.log(110 / 15)));
    const size = hide.see(JSON.stringify([eye.map(x => x.toPrecision(7)), axes.map(a => a.map(x => x.toFixed(6))), f.focal / f.width]), f, SHEET.height, ({ size, pass, block, first }) => { const focal = f.focal * size[0] / f.width; return HideRows.write({ eye: { ...xyz(eye), px: Math.max(sharp / focal * 0.9, 1e-4) }, right: { ...xyz(axes[0]), focal }, down: { ...xyz(axes[1]), lens: mm * (0.0107 - 0.0062 * wide) }, back: { ...xyz(axes[2]), sharp },
      size: { width: size[0], height: size[1], pass, block }, lo: { x: NET.lo, y: NET.lo, z: 0, cell: NET.cell }, n: { x: NET.n, y: NET.n, z: 0, first }, sun: { x: -0.7604, y: 0.6286, z: 0.1622, field: mm }, film: { key: 0.15 - 0.04 * wide } }); });
    if (hide.waits) this.lacking = true;
    return size;
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void { this.crowd?.encode(enc, between); this.sand?.encode(enc, between); this.hide?.encode(enc, between); this.swarm?.encode(enc); }
  destroy(): void { Object.assign(globalThis, { __smallReady: true }); this.deaf?.(); this.data.destroy(); this.sheets.destroy(); this.crowd?.destroy(); this.sand?.destroy(); this.hide?.destroy(); this.swarm?.destroy(); }
}
