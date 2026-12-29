/**
 * A disc in which planets form, marched into a layer of its own over the part of the picture where dust or a jet can be (birth/march.wgsl). At rest it is the mean of PASSES pictures with
 * other chances, a pass a picture; while the eye moves, one pass of wider texels. The body trace reads it at the place `ball` of the star it lies about. Nothing is made before the first one comes.
 */
import { Table } from '../../../engine/table';
import { computePipeline } from '../../gpu/pipelines';
import { retire } from '../../gpu/retired';
import { LAYER_TEXELS, type TableRoom } from '../tables';
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import { seconds, YEAR_S } from '../../../universe/clock';
import noiseWgsl from '../../../shaders/photometric/body/birth/noise.wgsl?raw';
import layerWgsl from '../../../shaders/photometric/body/birth/layer.wgsl?raw';
import marchWgsl from '../../../shaders/photometric/body/birth/march.wgsl?raw';
import lookWgsl from '../../../shaders/photometric/body/birth/look.wgsl?raw';
import type { Bands, BodyFrame } from '../frame';
import { eyeOf, window } from '../hole/layer';
import type { V3 } from '../light';
import type { PartLayer, TracePart } from '../parts';
import { radiance } from '../planck';
import { AU_M, type BodyScene } from '../scene';
import { boiledCode, boiledNumbers, boiledPoints, BOILED_REACH, BoilRows, BOIL_UNIT, RIM_NMGY } from './boiled';
import { BELTS, beltNumbers, beltReach, BeltRows, beltsCode } from './belts';
import { FieldRows, FieldTables, fieldCode, fieldReach, fieldRows, FIELDS, isField } from './field';
import { loadJet, type JetPiece } from './jet';
import { BirthTables } from './made';
import { optics, otherStar, planetLight, sizes, starSpec } from './optics';
import { at, bodies, type Birth } from './record';
import { wedgeFor } from './wedge';

const xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! });
/** Struct March of birth/march.wgsl. */
export const MarchRows = new Table('MARCH', {
  near: ['x', 'y', 'z', 'away'], right: ['x', 'y', 'z', 'pixel'], up: ['x', 'y', 'z', 'width'], fwd: ['x', 'y', 'z', 'height'],
  grid: ['r0', 'dl', 'rmax', 'rout'], cells: ['radii', 'from', 'rows', 'all'], many: ['dl', 'nr', 'nt', 'nf'], small: 3, medium: 3, star: ['r', 'g', 'b'], wind: ['r', 'g', 'b'], jet: ['dx', 'near', 'throat', 'on'],
  jetCells: ['x', 'y', 'z', 'light'], lines: 3, warm: ['r', 'g', 'b', 'on'], kv: ['small', 'medium', 'rd'], heat: ['skin', 'middle', 'least'],
  sand: ['sigma', 'opacity', 'glow', 'rout'], sandB: ['height', 'rs', 'light', 'beam'], tilt: ['break', 'tilt', 'node', 'warp'], spin: ['rmap', 'turn', 'rin'], unit: ['r', 'g', 'b'], turn: ['done:u32', 'first:u32', 'planets:u32', 'sand:u32'], planets: 8, painted: 4, fine: ['turb', 'h100', 'flare', 'octaves'], wedge: ['r', 'dl', 'lat', 'mid'], wedgeB: ['half', 'nr', 'nt', 'nf'],
} as const);
/** Struct Points. */
export const PointRows = new Table('POINTS', { count: ['n'], eye: ['x', 'y', 'z', 'seed'], rim: ['tau', 'hin', 'rag', 'tilt'], rimB: ['node', 'time'], at: 6 } as const);
/** Rows of birth/look.wgsl, in a layer of the shared tables. */
export const BirthRows = new Table('BIRTH', { unit: ['r', 'g', 'b', 'ball'], place: ['x', 'y', 'texel', 'km'], used: ['width', 'height', 'ready', 'points'], points: 24 } as const);

export const birthMarchCode = () => resolveWgslModule('body/birth/march.wgsl', { 'body/birth/march.wgsl': marchWgsl, 'body/birth/noise.wgsl': noiseWgsl, 'body/birth/layer.wgsl': layerWgsl });
/** What stands in the trace: the disc's light and its points over what is behind, then its star through its own part of the dust, then the rest of the ray through all of it. */
export const birthPart: TracePart = { id: 'birth', module: lookWgsl, tables: 1, at: {
  ball: `if (birth_open) { through = birth_behind * through / birth_before; birth_open = false; }
if (view.birth > 0u && birth_row(2u).z > 0.5 && f32(b.id) == birth_row(0u).w) {
  let seen = birth_look(id.xy);
  light += through * (seen.light + birth_points(p));
  if (dist == 0.0 && seen.dist > 0.0) { dist = seen.dist; }
  birth_behind = through * seen.clear;
  through = max(through * birth_clear(0) * birth_row(3u).w, vec3f(1e-18)); birth_before = through; birth_open = true;
}`,
  end: 'if (birth_open) { through = birth_behind * through / birth_before; birth_open = false; }' } };

/** Widest layer, texels: the kept pictures had 1600. Moving: so many. Passes at rest, of light and of cold sand. */
export const WIDEST = 1600, MOVING = 640, PASSES = 8, SAND_PASSES = 48;
/** From here on, um, warm dust gives way to the settled layer of large grains. */
export const SAND_UM = 100;
const EYE = 0, STAR_SHOWN = .02;
/** Which band sees which line: rows are the three channels, columns hydrogen, [S II], [O III]. By the first band, as in light.py. */
const LINES = [[[1, 1, .10], [.035, .09, 1], [.16, .02, .62]], [[.10, .5, 0], [0, 1.2, 0], [.4, .3, 0]], [[0, .0004, 0], [.001, .003, 0], [0, .0004, 0]]] as const;
const WIND = [[2.2e-16, 1.6e-17, 4e-17], [6e-14, 1.5e-14, 5e-15], [0, 2e-12, 1e-12]] as const;
/** Jet and wind that the second pass painted: light by wavelength (um) in the old unit, then their shapes (scenes.py JET, WIND). Between its wavelengths, the nearest within 8 %; else none. */
const JET_2 = { light: { .66: 2.2e-11, .55: 3e-12, .45: 5e-12, 1.65: 6e-12, 2.0: 5e-12, 12.8: 2e-13 }, shape: [1.4, .012, 24, 600] }, WIND_2 = { light: { 2.2: 3e-14, 2.0: 3e-14, 12.8: 2e-13, 7.7: 1.5e-13 }, shape: [.70, 25, 160, 0] } as const;
const lineAt = (t: Readonly<Record<string, number>>, um: number) => { const k = Object.keys(t).map(Number).sort((a, b) => Math.abs(Math.log(a / um)) - Math.abs(Math.log(b / um)))[0]!; return Math.abs(Math.log(k / um)) < .08 ? t[k]! : 0; };
const paintedOf = (b: Birth, um: readonly number[]) => { const j = b.second?.jet, own = typeof j === 'object' ? j : null; return ([[j ? own?.light ?? 1 : 0, JET_2.light, own?.shape ?? JET_2.shape], [Number(!!b.second?.wind), WIND_2.light, WIND_2.shape]] as const).flatMap(([on, light, shape]) => [...um.map(u => on && on * lineAt(light, u)), ...shape, 0]); };
const bandOf = (um: number) => um < 1 ? EYE : um < 5 ? 1 : 2;
/** One wavelength for each channel, at the source: the mean of the channel's. The old code took one each. */
export const waves = (bands: Bands): number[] => bands.channels.map(c => { const w = c.reduce((a, [, x]) => a + x, 0); return Number(((w ? c.reduce((a, [um, x]) => a + um * x, 0) / w : .55) / (1 + bands.z)).toPrecision(5)); });
/** Light of the old unit, a body of 5772 K, in each channel, nMgy a steradian. */
export const white = (bands: Bands): number[] => bands.channels.map(c => c.reduce((a, [um, w]) => a + w * radiance(5772, um, bands.z), 0));

/** The system at a moment: billows go on, the pattern turns with its planets, the tipped inner rim goes round in 16 years (planet-discs-2/clip.py). In steps of its frames, .625 years. */
export function birthAt(b: Birth, years: number): Birth {
  const y = Math.round(years / .625) * .625;
  if (!y) return b;
  const om = 2 * Math.PI * at(b, 'rmap') ** -1.5;
  return { ...b, params: { ...b.params, time: at(b, 'time') + 2 * Math.PI * y, rot: at(b, 'rot') + om * y, inner_node: at(b, 'inner_node') + 2 * Math.PI * y / 16 } };
}
/** Numbers of the march for one system, eye and set of bands; the pass and the strip are put in later. */
export function marchNumbers(b: Birth, t: Pick<BirthTables, 'dust' | 'light' | 'flow'> & Partial<Pick<BirthTables, 'wedge'>>, jet: JetPiece | null, bands: Bands, e: { near: V3; away: number; right: V3; up: V3; fwd: V3; pixel: number; width: number; height: number }): { data: Float32Array<ArrayBuffer>; unit: number[]; sand: boolean } {
  const um = waves(bands), sand = Math.min(...um) >= SAND_UM, o = um.map(optics), star = starSpec(b, um), w = t.wedge?.of, dust = t.dust, light = t.light, dl = dust ? Math.log(b.rmax / b.r0) / dust.cells.shape[0] : 1, thermal = Math.max(...um) > 2.5 && !sand, k = bandOf(um[0]!), warm = um.map(u => 14387.769 / u / 5772);
  const L = (b.lum * (1 + b.rim)) ** .25, planets = b.planets && t.flow ? bodies(b, t.flow) : [], v = optics(.55), rout = .85 * at(b, 'rd'), rs = at(b, 'rs'), jetOn = !!jet && !!b.jet && !sand;
  // Cold sand: 45 Earth masses of grains to 2 mm, .008 of its radius thick (planet-discs-2/sand.py). Each channel takes the middle one's opacity: the shader has one.
  const s = sand ? sizes(um[1]!, 2000) : [0, 0, 0] as const, al = sand ? s[1] * (1 - s[2]) / (s[0] + s[1] * (1 - s[2])) : 0, eps = 2 * Math.sqrt(1 - al) / (1 + Math.sqrt(1 - al)), au = 1.495978707e13;
  const glow = (T: number, c: number) => Math.expm1(warm[c]!) / Math.expm1(warm[c]! * 5772 / T);
  // The layer's unit: a power of two under the brightest it can hold.
  const unit = um.map((_, c) => 2 ** (Math.ceil(Math.log2(sand ? glow(150, c) : Math.max(4 * Math.PI * star[c]! / b.r0 ** 2, thermal ? glow(285 * L * b.r0 ** -.42, c) : 0))) - 14));
  const data = MarchRows.patch({
    near: { ...xyz(e.near), away: e.away }, right: { ...xyz(e.right), pixel: e.pixel }, up: { ...xyz(e.up), width: e.width }, fwd: { ...xyz(e.fwd), height: e.height },
    grid: { r0: b.r0, dl, rmax: b.rmax * .999, rout: 5 * at(b, 'rd') }, cells: dust ? { radii: dust.kept.radii, from: dust.kept.from, rows: dust.kept.rows, all: dust.cells.shape[1] } : { radii: 1, from: 0, rows: 1, all: 1 },
    many: light ? { dl: dl * light.of.cells.by[0], nr: light.cells[0], nt: light.cells[1], nf: light.cells[2] } : { dl: 1, nr: 2, nt: 2, nf: 2 }, small: o.flatMap(x => [...x[0], 0]), medium: o.flatMap(x => [...x[1], 0]),
    star: rgb(star), wind: rgb(WIND[k]!.map(x => jetOn ? x * b.wind : 0)), jet: jetOn ? { dx: jet.dx * b.jet!.unit, near: 80, throat: .35, on: 1 } : { dx: 1, near: 1, throat: 1, on: 0 }, jetCells: jet ? { x: jet.cells[0], y: jet.cells[1], z: jet.cells[2], light: jetOn ? jet.lightOf(b.jet!.lum, b.jet!.unit) : 0 } : { x: 2, y: 2, z: 2, light: 0 },
    lines: LINES[k]!.flatMap(r => [...r, 0]), warm: { ...rgb(warm), on: Number(thermal) }, kv: { small: v[0][0] + v[0][1], medium: v[1][0] + v[1][1], rd: at(b, 'rd') }, heat: { skin: 285 * L, middle: 88 * L, least: 11 },
    sand: { sigma: 45 * 5.9722e27 / (2 * Math.PI * rs ** .8 * rout ** 1.2 / 1.2 * au ** 2), opacity: s[0], glow: eps, rout }, sandB: { height: .008, rs, light: b.lum ** .25, beam: sand && e.away > 0 ? 3 / 2.355 / (e.away * e.pixel) : 0 },
    tilt: { break: at(b, 'rbreak'), tilt: at(b, 'tiltin'), node: at(b, 'tiltnode'), warp: at(b, 'warp') }, spin: { rmap: at(b, 'rmap'), turn: at(b, 'rot'), rin: at(b, 'rin') }, unit: rgb(unit), turn: { done: 0, first: 0, planets: planets.length, sand: Number(sand) },
    planets: [...planets.flatMap(p => [...p.pos, b.second ? .2 : .05, ...planetLight(um, !!b.second).map(x => x / (4 * Math.PI) * (b.second ? .15 : 1)), p.disc]), ...Array<number>(32).fill(0)].slice(0, 32),
    painted: paintedOf(b, um), fine: { turb: at(b, 'turb'), h100: at(b, 'h100') / 100, flare: at(b, 'flare'), octaves: b.second?.fine ?? 0 },
    wedge: w ? { r: w.r1, dl: Math.log(w.r2 / w.r1) / w.shape[0], lat: w.lat, mid: w.mid } : { r: 1, dl: 1, lat: 1, mid: 0 }, wedgeB: w ? { half: w.half, nr: w.shape[0], nt: w.shape[1], nf: w.shape[2] } : { half: 1, nr: 0, nt: 0, nf: 0 },
  }).data;
  return { data: data as Float32Array<ArrayBuffer>, unit, sand };
}
/** Light and place of its points: what the star's warm rim adds to the star, its planets, a second star. Flux times au^2 in old units. */
export const shownOf = (b: Birth, um: readonly number[]) => b.second ? b.second.shown[um[0]! < 1 ? 0 : 1] : STAR_SHOWN;
export function pointsOf(b: Birth, flow: BirthTables['flow'], um: readonly number[]): { at: V3; flux: number[] }[] {
  const bare = starSpec({ ...b, rim: 0 }, um), rim = starSpec(b, um).map((x, i) => 4 * Math.PI * (x - bare[i]!) * shownOf(b, um)), all: { at: V3; flux: number[] }[] = [{ at: [0, 0, 0], flux: rim }], young = flow ? bodies(b, flow) : [];
  if (b.planets) for (const p of young) all.push({ at: p.pos, flux: planetLight(um, !!b.second) });
  if (b.other && young[0]) all.push({ at: young[0].pos, flux: otherStar(b.other.lum, b.other.teff, um) });
  return all.slice(0, 6);
}

type Alone = 'boiled' | 'belts' | 'field';
interface Job { width: number; height: number; done: number; data: Float32Array<ArrayBuffer>; points: boolean; alone: Alone | null; sand: boolean }
interface View { centre: V3; e: ReturnType<typeof eyeOf>; w: { x: number; y: number; w: number; h: number }; near: V3; away: number; fwd: V3; texel: number; wide: number; high: number; still: boolean; /** The eye to seven digits: less than that is no other picture, and the mean of the passes goes on. */ key: string }
type Bound = GPUBuffer | GPUBindingResource;
export class BirthLayer implements PartLayer {
  readonly part = birthPart;
  private readonly points: GPUBuffer; private readonly none3: GPUTexture; private readonly none2: GPUTexture; private readonly sampler: GPUSampler;
  private seen: GPUTexture[] = []; private readonly strips: GPUBuffer[] = [];
  private pipes?: { march: GPUComputePipeline; second: GPUComputePipeline; clear: GPUComputePipeline }; private asked = false; private failed = false; private readonly own: Partial<Record<Alone, GPUComputePipeline>> = {}; private readonly ownAsked = new Set<string>();
  private tables: BirthTables | null = null; private next: BirthTables | null = null; private of = '';
  private fields: FieldTables | null = null;
  private jet: JetPiece | null = null; private jetV: GPUTexture | null = null; private jetAsked = false; private jetTries = 0; private jetLost = false;
  private shown = ''; private done = 0; private most = PASSES; private last = ''; private turn = 0; private job: Job | null = null;

  /** `tables`: a test or tool hands in its own. */
  constructor(private readonly device: GPUDevice, private readonly ready: () => void, private readonly tablesOf = (b: Birth) => new BirthTables(device, b, ready), /** Bytes on the card that nobody has asked for yet. */ private readonly free = () => 0) {
    const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, T = GPUTextureUsage.TEXTURE_BINDING;
    this.points = device.createBuffer({ label: 'birth points', size: 16 * PointRows.rows, usage: U });
    this.none3 = device.createTexture({ label: 'birth none', format: 'rgba16float', dimension: '3d', size: [2, 2, 2], usage: T }); this.none2 = device.createTexture({ label: 'birth none', format: 'r32float', size: [2, 2], usage: T });
    this.sampler = device.createSampler({ addressModeU: 'repeat', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge', magFilter: 'linear', minFilter: 'linear' });
    this.room(256, 256);
  }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.birth); }
  wanted(scene: BodyScene) { return BirthLayer.wanted(scene); }
  get waits() { return !this.failed && (!!this.fields && !this.fields.done && !this.fields.failed || (this.alone ? !this.own[this.alone] : this.asked && (!this.pipes || !this.tables?.done && !this.tables?.failed || !!this.tables?.fining || this.jetAsked && !this.jet && !this.jetLost || this.done < this.most)) || !!this.alone && this.done < this.most); }
  /** The shader of the one in the scene, where it needs no grid. */
  private alone: Alone | null = null;
  /** The scene has gone on: the fine piece goes, the rest stays for the way back. */
  leave(): void { this.tables?.near(null); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 31, resource: this.seen[this.turn]!.createView() }]; }

  private room(width: number, height: number): boolean {
    // One row more than the picture needs: how much of each point's light comes through (march.wgsl, clear).
    height++; const now = this.seen[0], up = (n: number) => Math.ceil(n / 256) * 256;
    if (now && now.width >= width && now.height >= height) return false;
    const size = [Math.max(now?.width ?? 0, up(width)), Math.max(now?.height ?? 0, up(height))]; retire(this.device, ...this.seen);
    this.seen = [0, 1].map(i => this.device.createTexture({ label: `birth light seen ${i}`, format: 'rgba32uint', size, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING })); this.shown = '';
    return true;
  }
  private ask(): void {
    if (this.asked) return;
    this.asked = true; const d = this.device, module = d.createShaderModule({ label: 'birth march', code: birthMarchCode() }), make = (entryPoint: string) => computePipeline(d, `birth ${entryPoint}`, { label: `birth ${entryPoint}`, layout: 'auto', compute: { module, entryPoint } });
    void Promise.all([make('march'), make('second'), make('clear')]).then(([march, second, clear]) => { this.pipes = { march, second, clear }; this.ready(); }, (e: unknown) => { this.failed = true; console.error('A disc in which planets form cannot be drawn: its shaders.', e); this.ready(); });
  }
  private askJet(): void {
    if (this.jetAsked) return;
    this.jetAsked = true;
    void loadJet().then(j => { this.jet = j; this.jetV = this.device.createTexture({ label: 'birth jet', format: 'rgba16float', dimension: '3d', size: j.cells, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      this.device.queue.writeTexture({ texture: this.jetV }, j.half, { bytesPerRow: 8 * j.cells[0], rowsPerImage: j.cells[1] }, j.cells); this.ready(); }, (e: unknown) => {
      // It may not have come over the net: again after 1, 4 and 16 seconds, then the disc is drawn without it.
      if (this.jetTries < 3) setTimeout(() => { this.jetAsked = false; this.ready(); }, 1000 * 4 ** this.jetTries++); else { this.jetLost = true; console.error('The jet of a young star did not come.', e); this.ready(); }
    });
  }
  /** Tables of the system of this moment. While those of another moment are made the earlier ones stand; when they are whole they are let go. */
  private system(b: Birth, um: number[], sand: boolean): BirthTables {
    const key = JSON.stringify([b.kind, b.params]);
    if (!this.tables || this.tables.birth.kind !== b.kind) { this.tables?.destroy(); this.next?.destroy(); this.next = null; this.tables = this.tablesOf(b); this.of = key; }
    else if (key !== this.of && !this.next && this.tables.done) { this.next = this.tablesOf(b); this.next.ask(um, sand); }
    if (this.next?.done) { this.tables.destroy(); this.tables = this.next; this.of = JSON.stringify([this.tables.birth.kind, this.tables.birth.params]); this.next = null; }
    this.tables.ask(um, sand);
    return this.tables;
  }

  /** Where the disc stands in the picture and the part of it that is marched; null: none of it. */
  private seenFrom(f: BodyFrame, row: number, axes: readonly number[], reach: number): View | null {
    const auKm = AU_M / 1e3, centre = f.eyeKm[row]!, w = window(centre, reach * auKm, f.focal, f.width, f.height);
    if (!w || reach * auKm / Math.hypot(...centre) * f.focal < 1) return null;
    const e = eyeOf(centre, [0, 1, 2].map(i => f.view(axes.slice(3 * i, 3 * i + 3))), auKm), away = Math.max(0, -(e.eye[0] * e.fwd[0] + e.eye[1] * e.fwd[1] + e.eye[2] * e.fwd[2]));
    const view = [...e.eye, ...e.fwd, ...e.up, f.focal, f.width, f.height].map(x => x.toPrecision(7)).join(), still = view === this.last; this.last = view;
    const cap = still ? WIDEST : MOVING, texel = Math.max(1, w.w / cap, w.h / cap), wide = Math.ceil(w.w / texel), high = Math.ceil(w.h / texel), aside = [(w.x + wide * texel / 2 - f.width / 2) / f.focal, -(w.y + high * texel / 2 - f.height / 2) / f.focal] as const;
    // The window's own middle on the image plane goes into the forward axis; rays are told from the point of the middle ray nearest the star.
    const fwd = e.fwd.map((x, i) => x + aside[0] * e.right[i]! + aside[1] * e.up[i]!) as V3, near = e.eye.map((x, i) => x + away * fwd[i]!) as V3;
    return { centre, e, w, near, away, fwd, texel, wide, high, still, key: view };
  }
  /** Head of the trace's part, and the next pass if one is to be made. True: the trace must bind it again. */
  private give(v: View, row: number, data: Float32Array<ArrayBuffer>, light: number[], points: { at: V3; flux: number[]; which: number }[], shown: number, of: string, alone: Alone | null, sand = false): boolean {
    const now = `${v.key} ${v.wide} ${v.high} ${v.texel} ${light.join()} ${of}`, fresh = this.room(v.wide, v.high);
    if (now !== this.shown || fresh) { this.shown = now; this.done = 0; }
    const on = points.flatMap(p => {
      const to = p.at.map((x, k) => x - v.e.eye[k]!), a = (u: V3) => to[0]! * u[0] + to[1]! * u[1] + to[2]! * u[2], z = a(v.e.fwd);
      return [z > 0 ? a(v.e.right) / z : 1e6, z > 0 ? -a(v.e.up) / z : 1e6, p.which, shown, ...p.flux.map(x => x / Math.max(z * z, 1e-12)), 0];
    });
    this.tell(BirthRows.patch({ unit: { ...rgb(light), ball: row }, place: { x: v.w.x, y: v.w.y, texel: v.texel, km: AU_M / 1e3 }, used: { width: v.wide, height: v.high, ready: 1, points: points.length }, points: [...on, ...Array<number>(96).fill(0)].slice(0, 96) }).data as Float32Array<ArrayBuffer>);
    if (this.done < this.most) {
      this.job = { width: v.wide, height: v.high, done: this.done, data, points: !alone, alone, sand }; this.turn = 1 - this.turn; this.done++;
      queueMicrotask(this.ready); return true;
    }
    if (!v.still) queueMicrotask(this.ready);
    return fresh;
  }
  /** Its rows for the trace, in its layer of the tables. */
  private tell(rows: Float32Array): void { const all = new Float32Array(4 * LAYER_TEXELS); all.set(rows); this.table!.put(0, all); }
  private table?: TableRoom;
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): boolean {
    if (!room) throw new Error('A disc needs its place among the tables');
    this.table = room;
    this.job = null; const row = f.order.findIndex(s => s.birth), birth = f.order[row]?.birth, none = () => { this.tell(new Float32Array(4 * BirthRows.rows)); return false; };
    if (!birth) return none();
    const um = waves(bands), W = white(bands); this.alone = typeof birth.disc !== 'string' ? null : birth.disc === 'boiled' ? 'boiled' : isField(birth.disc) ? 'field' : 'belts';
    if (this.fields && this.fields.kind !== birth.disc) { this.fields.destroy(); this.fields = null; }
    if (isField(birth.disc)) {
      this.askOwn('field', fieldCode); this.most = PASSES; const kind = birth.disc, sand = Math.min(...um) >= SAND_UM, t = this.fields ??= new FieldTables(this.device, kind, this.ready); t.ask(um, sand);
      const v = this.own.field && t.heat && (sand || t.light) ? this.seenFrom(f, row, birth.axes, fieldReach(FIELDS[kind])) : null; if (!v) return none();
      const m = fieldRows(kind, um, sand, { ...v, right: v.e.right, up: v.e.up, pixel: v.texel / f.focal, width: v.wide, height: v.high });
      return this.give(v, row, m.data, m.unit.map((x, c) => x * W[c]!), [], 0, `${kind} ${sand ? 'sand' : t.light!.key}`, 'field', sand);
    }
    if (typeof birth.disc === 'string' && birth.disc !== 'boiled') {
      this.askOwn('belts', beltsCode); this.most = PASSES; const b = BELTS[birth.disc], v = this.own.belts && this.seenFrom(f, row, birth.axes, beltReach(b));
      if (!v) return none();
      const m = beltNumbers(b, um, { ...v, right: v.e.right, up: v.e.up, pixel: v.texel / f.focal, width: v.wide, height: v.high });
      return this.give(v, row, m.data, m.unit.map((x, c) => x * W[c]!), [], 0, birth.disc, 'belts');
    }
    if (birth.disc === 'boiled') {
      this.askOwn('boiled', boiledCode); this.most = PASSES; const v = this.own.boiled && this.seenFrom(f, row, birth.axes, BOILED_REACH), seen = um.map(u => u > .38 && u < .75 ? RIM_NMGY : 0);
      return v ? this.give(v, row, boiledNumbers({ ...v, eye: v.e.eye, right: v.e.right, up: v.e.up, pixel: v.texel / f.focal, width: v.wide, height: v.high }), seen.map(x => x * BOIL_UNIT), boiledPoints().map(p => ({ at: p.at, flux: p.flux.map((x, c) => x * seen[c]!), which: -1 })), 0, 'boiled', 'boiled') : none();
    }
    this.ask();
    const sandOnly = Math.min(...um) >= SAND_UM, t = this.system(birthAt(birth.disc, seconds(scene.time - birth.since) / YEAR_S), um, sandOnly), b = t.birth;
    if (b.jet && !sandOnly) this.askJet();
    if (!this.pipes || (sandOnly ? !t.sand : !t.light || !t.dust)) return none();
    const v = this.seenFrom(f, row, birth.axes, sandOnly ? 1.87 * at(b, 'rd') : b.rmax);
    if (!v) { t.near(null); return none(); }
    // One that stands close by has a finer piece of the grid about it.
    if (!sandOnly && !b.second) { const w = wedgeFor(b, v.e.eye, v.e.fwd); t.near(w && !v.still ? undefined : w, this.free()); } else t.near(null);
    const m = marchNumbers(b, t, this.jet, bands, { near: v.near, away: v.away, right: v.e.right, up: v.e.up, fwd: v.fwd, pixel: v.texel / f.focal, width: v.wide, height: v.high }), pts = m.sand ? [] : pointsOf(b, t.flow, um);
    this.most = m.sand ? SAND_PASSES : PASSES;
    this.device.queue.writeBuffer(this.points, 0, PointRows.patch({ count: { n: pts.length }, eye: { ...xyz(v.e.eye), seed: at(b, 'seed') }, rim: { tau: at(b, 'tau_in'), hin: at(b, 'hin'), rag: at(b, 'inner_rag'), tilt: at(b, 'inner_tilt') }, rimB: { node: at(b, 'inner_node'), time: at(b, 'time') },
      at: [...pts.flatMap(p => [...p.at, 0]), ...Array<number>(24).fill(0)].slice(0, 24) }).data as Float32Array<ArrayBuffer>);
    return this.give(v, row, m.data, m.unit.map((x, c) => x * W[c]!), pts.map((p, i) => ({ at: p.at, flux: p.flux.map((x, c) => x * W[c]!), which: i })), m.sand ? 0 : shownOf(b, um), `${t.dust?.which} ${t.light?.key} ${this.of} ${!!this.jet} ${t.wedge?.key}`, null, m.sand);
  }
  private askOwn(which: Alone, code: () => string): void {
    if (this.ownAsked.has(which)) return;
    this.ownAsked.add(which); const d = this.device, label = `birth ${which}`;
    void computePipeline(d, label, { label, layout: 'auto', compute: { module: d.createShaderModule({ label, code: code() }), entryPoint: which } }).then(p => { this.own[which] = p; this.ready(); }, (e: unknown) => { this.failed = true; console.error(`Dust round a star cannot be drawn: ${which}.`, e); this.ready(); });
  }
  /** The next pass, before the trace that reads it: strips of at most 16384 texels. */
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const j = this.job, d = this.device, t = this.tables;
    if (!j || !(j.alone ? this.own[j.alone] : this.pipes && t)) return;
    const run = (p: GPUComputePipeline, label: string, bound: Record<number, Bound>, groups: [number, number, number]) => { const c = enc.beginComputePass({ label }); c.setPipeline(p);
      c.setBindGroup(0, d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(bound).map(([b, r]) => ({ binding: Number(b), resource: r instanceof GPUBuffer ? { buffer: r } : r })) })); c.dispatchWorkgroups(...groups); c.end(); };
    const rows = Math.max(4, Math.floor(16384 / j.width / 4) * 4), done = j.alone === 'boiled' ? BoilRows.float('turn', 'done') : j.alone === 'field' ? FieldRows.float('turn', 'done') : j.alone ? BeltRows.float('turn', 'done') : MarchRows.float('turn', 'done'), grid = (t?.dust?.grid ?? this.none3).createView(), strip = (i: number) => this.strips[i] ??= d.createBuffer({ label: 'birth strip', size: 16 * Math.max(MarchRows.rows, BoilRows.rows, FieldRows.rows), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    for (let y = 0, i = 0; y < j.height; y += rows, i++) {
      const v = j.data.slice(), n = new Uint32Array(v.buffer); n[done] = j.done; n[done + 1] = y; d.queue.writeBuffer(strip(i), 0, v);
      const size: [number, number, number] = [Math.ceil(j.width / 8), Math.ceil(Math.min(rows, j.height - y) / 4), 1], out = { 6: this.seen[this.turn]!.createView(), 7: this.seen[1 - this.turn]!.createView() };
      if (j.alone === 'field') { const q = this.fields, l = q?.light, none = this.none3; if (q?.heat) run(this.own.field!, 'birth field', { 0: strip(i), 1: (l?.columns ?? none).createView(), 2: (l?.many[0] ?? none).createView(), 3: (l?.many[1] ?? none).createView(), 4: (l?.many[2] ?? none).createView(), 5: this.sampler, 8: q.heat.createView(), ...out }, size); }
      else if (j.alone) run(this.own[j.alone]!, `birth ${j.alone}`, { 0: strip(i), ...out }, size);
      else if (this.pipes && t) {
        if (!i && j.points) run(this.pipes.clear, 'birth points', { 0: strip(0), 1: grid, 5: this.sampler, 6: out[6], 9: this.points }, [6, 1, 1]);
        const light = { 0: strip(i), 1: grid, 2: (t.light?.a ?? this.none3).createView(), 3: (t.light?.b ?? this.none3).createView(), 5: this.sampler, ...out };
        if (t.birth.second && t.light && !j.sand) run(this.pipes.second, 'birth second march', { ...light, 9: this.points }, size);
        else run(this.pipes.march, 'birth march', { ...light, 4: (this.jetV ?? this.none3).createView(), 8: (t.sand ?? this.none2).createView(), 10: (t.wedge?.grid ?? this.none3).createView() }, size);
      }
      between?.();
    }
  }
  destroy(): void { this.fields?.destroy(); this.tables?.destroy(); this.next?.destroy(); for (const x of [this.points, this.none2, this.none3, this.jetV, ...this.seen, ...this.strips]) x?.destroy(); }
}
