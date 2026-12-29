/** The sun view on the graphics card: when a square must be drawn anew, and with which things. */
import type { BodyFrame } from '../../photometric/body/frame';
import type { BodyScene } from '../../photometric/body/scene';
import { retire } from '../../photometric/gpu/retired';
import type { FramesNow, Seen } from '../items';
import type { V3 } from '../matter/types';
import { groundOf } from '../surface/frame';
import { SHEET_BYTES, SUN_SHEETS, SUN_VIEWS } from '../../photometric/body/sunsheets';
import { CARRIED_BYTES } from './carried';
import { FACE, FACES, LAMP_VIEW_BYTES, LAMP_VIEWS, lampWords, type LampView } from './lamp-view';
import { SQUARES, SUN_STEP, TEXELS, VIEW_BYTES, dot, leftOf, middle, noView, sunAxes, viewWords, type Before, type SunAxes } from './view';

/** Farther than this from every ground the view hangs in the system's own frame, m. */
const NEAR_GROUND = 1e5;

/** For one picture: the light's axes and the squares' middles, in a frame named here. */
export interface SunNow { frame: string; eyeM: V3; axes: SunAxes; middles: V3[]; onView: V3[]; wide: number; world: number; before: Before | null }

/** Null where there is no sun. `last`: of the picture before; its axes are kept while the sun has hardly moved. */
export function sunNow(scene: BodyScene, f: BodyFrame, now: FramesNow, last: SunNow | null): SunNow | null {
  const row = f.sourceRow[0];
  if (row === undefined) return null;
  let world = 0, near = Infinity;
  f.eyeKm.forEach((c, i) => { const h = Math.hypot(...c) * 1e3 - f.order[i]!.radiusM; if (f.order[i]!.albedo !== undefined && h < near) { near = h; world = i; } });
  const frame = near < NEAR_GROUND ? groundOf(scene, f.order[world]!.id) : scene.frame.id, at = now.in(frame);
  if (!at) return null;
  const c = f.eyeKm[row]!, l = Math.hypot(...c), to = [0, 1, 2].map(i => (at.axes[0]![i]! * c[0] + at.axes[1]![i]! * c[1] + at.axes[2]![i]! * c[2]) / l) as unknown as V3;
  const same = last?.frame === frame && Math.hypot(...last.axes.z.map((x, i) => x - to[i]!)) < SUN_STEP, axes = same ? last.axes : sunAxes(to), eyeM = at.eye.map(x => x * at.metres) as unknown as V3;
  const wide = Math.asin(Math.min(1, f.order[row]!.radiusM / 1e3 / l));
  // The one dark ball that hides most of it.
  let before: Before | null = null;
  f.eyeKm.forEach((m, i) => {
    const d = Math.hypot(...m), s = f.order[i]!; if (i === row || i === world || s.albedo === undefined || d >= l) return;
    const off = m.map((x, k) => x / d - c[k]! / l), on = [0, 1, 2].map(k => at.axes[0]![k]! * off[0]! + at.axes[1]![k]! * off[1]! + at.axes[2]![k]! * off[2]!) as unknown as V3, b: Before = [dot(on, axes.x) / wide, dot(on, axes.y) / wide, Math.asin(Math.min(1, s.radiusM / 1e3 / d)) / wide];
    if (dot(m as unknown as V3, c as unknown as V3) > 0 && leftOf(b) < (before ? leftOf(before) : 1)) before = b;
  });
  return { frame, eyeM, axes, middles: SQUARES.map(w => middle(eyeM, axes, w)), onView: at.axes, wide, world, before };
}
/** Where a thing lies in a square: from its middle, on the light's axes. */
export function inLight(s: Seen, sun: SunNow, square: number): V3 {
  // Back from the view's axes to the frame's: the thing from the eye.
  const v = [0, 1, 2].map(i => sun.onView[0]![i]! * s.at[0] + sun.onView[1]![i]! * s.at[1] + sun.onView[2]![i]! * s.at[2]) as unknown as V3, m = sun.middles[square]!;
  return [sun.axes.x, sun.axes.y, sun.axes.z].map((a, i) => dot(v, a) + dot(sun.eyeM, a) - m[i]!) as unknown as V3;
}

/** Of the views from the suns: where the sheets lie, and what they hold. */
export interface LandShade { sheets: GPUBuffer; map: GPUTexture }
/** `stamp`: another number whenever its rows or its level are others. */
export interface Caster { stamp: number }

export class SunView {
  readonly uniform: GPUBuffer; readonly sampler: GPUSampler;
  /** Three squares, then a layer for each lamp that has a view, once there has been one; one texel each until the first thing casts a shadow. */
  depth: GPUTexture;
  /** What the shader is told of each picture it draws: the sun's squares, and once a lamp has had a view, for each of those the faces of its picture. Then it is another list. */
  squares: readonly GPUBuffer[];
  private drawn: string[] = [];
  /** What the shaders get of it now, without what the ground carries (view.ts `viewWords`). */
  words = noView();
  /** The same for the trace of the spheres: with the lamps' views behind (body/thingsun.ts). */
  told = new Float32Array(0);
  /** Squares, and layers of lamps, to be drawn in this picture. One counts as drawn when it is recorded, not before (`took`). */
  stale: { square: number; key: string }[] = [];

  /** What the land itself hides: the views from the suns (photometric/body/sunview.ts), the one map that haze, ground and things ask. Set by the body pass for each picture; without them nothing is hidden. */
  get land(): LandShade { return this.shade ?? this.none; }
  set land(v: LandShade | null) { this.shade = v; }
  private shade: LandShade | null = null; private readonly none: LandShade;
  /** Its bindings, where a shader has body/sunview.wgsl. */
  landEntries(): GPUBindGroupEntry[] { const { sheets, map } = this.land; return [{ binding: 26, resource: { buffer: sheets } }, { binding: 27, resource: map.createView({ dimension: '2d-array' }) }]; }

  constructor(private readonly device: GPUDevice) {
    this.none = { sheets: device.createBuffer({ label: 'no sun sheets', size: SHEET_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), map: device.createTexture({ label: 'no views from the suns', format: 'rgba32float', size: [1, 1, SUN_VIEWS * SUN_SHEETS], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }) };
    this.uniform = device.createBuffer({ label: 'sun view', size: VIEW_BYTES + CARRIED_BYTES + LAMP_VIEW_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.squares = SQUARES.map((_, i) => this.square(i, 0, 0));
    this.sampler = device.createSampler({ label: 'sun view', compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' });
    this.depth = this.make(1, SQUARES.length);
    this.off();
  }
  private square(...w: [layer: number, lamp: number, face: number]): GPUBuffer { const b = this.device.createBuffer({ label: 'sun square', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, new Uint32Array([...w, 0])); return b; }
  private make(size: number, layers: number): GPUTexture {
    return this.device.createTexture({ label: 'sun depth', format: 'depth32float', size: [size, size, layers], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  }
  /** Nothing casts a shadow. */
  off(): void { if (this.stale.length || this.on !== false) { this.on = false; this.stale = []; this.words = noView(); this.told = this.words; this.device.queue.writeBuffer(this.uniform, 0, this.words); } }
  private on?: boolean;

  /** `casters`: for each square what goes into it, then for each of the `lamps`, in the order of their rows. `moving`: something among the casters changes with time. `bare`: the join darkens the ground (join.wgsl). */
  write(sun: SunNow | null, casters: readonly (readonly Caster[])[], moving: string, bare: boolean, lamps: readonly LampView[] = []): void {
    if (casters.every(c => !c.length)) { this.off(); return; }
    if (lamps.length && this.squares.length === SQUARES.length) this.squares = [...this.squares, ...Array.from({ length: LAMP_VIEWS * FACES }, (_, i) => this.square(SQUARES.length + Math.floor(i / FACES), Math.floor(i / FACES), i % FACES))];
    const layers = Math.max(this.depth.width === TEXELS ? this.depth.depthOrArrayLayers : 0, SQUARES.length + (lamps.length ? LAMP_VIEWS : 0));
    if (this.depth.width !== TEXELS || this.depth.depthOrArrayLayers < layers) { retire(this.device, this.depth); this.depth = this.make(TEXELS, layers); this.drawn = []; }
    this.on = true;
    const on = (v: V3): V3 => [dot(sun!.onView[0]!, v), dot(sun!.onView[1]!, v), dot(sun!.onView[2]!, v)], rows = lampWords(lamps);
    this.words = sun && SQUARES.some((_, k) => casters[k]!.length) ? viewWords(0, sun.wide, sun.axes, sun.middles, sun.eyeM, on, sun.world, bare, sun.before) : noView(); this.words[27] = lamps.length; this.device.queue.writeBuffer(this.uniform, 0, this.words);
    this.told = new Float32Array([...this.words, ...rows]); if (lamps.length) this.device.queue.writeBuffer(this.uniform, VIEW_BYTES + CARRIED_BYTES, rows);
    this.stale = [...SQUARES, ...lamps].flatMap((_, square) => {
      if (square < SQUARES.length && !sun) return [];
      let stamp = casters[square]!.length;
      for (const c of casters[square]!) stamp = Math.imul(stamp ^ c.stamp, 16777619) >>> 0;
      const lamp = lamps[square - SQUARES.length], key = `${lamp ? lamp.key : `${sun!.frame}|${sun!.axes.z.join()}|${sun!.middles[square]!.join()}`}|${stamp}|${moving}`;
      return key === this.drawn[square] ? [] : [{ square, key }];
    });
  }
  private carriedNow = '';
  /** Which cells of small things are filled (carried.ts); null: none, the ground carries all of them. */
  carry(words: Uint32Array<ArrayBuffer> | null): void {
    const w = words ?? new Uint32Array(CARRIED_BYTES / 4), key = w.join();
    if (key !== this.carriedNow) { this.carriedNow = key; this.device.queue.writeBuffer(this.uniform, VIEW_BYTES, w); }
  }
  /** This square has been recorded. */
  took(s: { square: number; key: string }): void { this.drawn[s.square] = s.key; }
  /** What was drawn is gone or was refused. */
  forget(): void { this.drawn = []; }
  /** The pictures that fill a layer: which numbers they are told, and where in it they lie. */
  parts(square: number, lamps: readonly LampView[]): { square: number; x: number; y: number; size: number }[] {
    const n = square - SQUARES.length;
    if (n < 0) return [{ square, x: 0, y: 0, size: TEXELS }];
    const first = SQUARES.length + n * FACES;
    return lamps[n]!.tan ? [{ square: first, x: 0, y: 0, size: TEXELS }] : Array.from({ length: FACES }, (_, f) => ({ square: first + f, x: f % 3 * FACE, y: Math.floor(f / 3) * FACE, size: FACE }));
  }
  destroy(): void { this.none.sheets.destroy(); this.none.map.destroy(); this.uniform.destroy(); this.depth.destroy(); for (const b of this.squares) b.destroy(); }
}
