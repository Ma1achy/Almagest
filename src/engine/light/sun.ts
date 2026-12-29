/** The sun view on the graphics card: when a square must be drawn anew, and with which things. */
import type { BodyFrame } from '../../photometric/body/frame';
import type { BodyScene } from '../../photometric/body/scene';
import { retire } from '../../photometric/gpu/retired';
import type { FramesNow, Seen } from '../items';
import type { V3 } from '../matter/types';
import { groundOf } from '../surface/frame';
import { CARRIED_BYTES } from './carried';
import { SQUARES, SUN_STEP, TEXELS, VIEW_BYTES, dot, middle, noView, sunAxes, viewWords, type SunAxes } from './view';

/** Farther than this from every ground the view hangs in the system's own frame, m. */
const NEAR_GROUND = 1e5;

/** For one picture: the light's axes and the squares' middles, in a frame named here. */
export interface SunNow { frame: string; eyeM: V3; axes: SunAxes; middles: V3[]; onView: V3[]; wide: number; world: number }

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
  return { frame, eyeM, axes, middles: SQUARES.map(w => middle(eyeM, axes, w)), onView: at.axes, wide: Math.asin(Math.min(1, f.order[row]!.radiusM / 1e3 / l)), world };
}
/** Where a thing lies in a square: from its middle, on the light's axes. */
export function inLight(s: Seen, sun: SunNow, square: number): V3 {
  // Back from the view's axes to the frame's: the thing from the eye.
  const v = [0, 1, 2].map(i => sun.onView[0]![i]! * s.at[0] + sun.onView[1]![i]! * s.at[1] + sun.onView[2]![i]! * s.at[2]) as unknown as V3, m = sun.middles[square]!;
  return [sun.axes.x, sun.axes.y, sun.axes.z].map((a, i) => dot(v, a) + dot(sun.eyeM, a) - m[i]!) as unknown as V3;
}

/** `stamp`: another number whenever its rows or its level are others. */
export interface Caster { stamp: number }

export class SunView {
  readonly uniform: GPUBuffer; readonly sampler: GPUSampler;
  /** Three squares; one texel each until the first thing casts a shadow. */
  depth: GPUTexture;
  readonly squares: GPUBuffer[];
  private drawn: string[] = ['', '', ''];
  /** What the shaders get of it now, without what the ground carries (view.ts `viewWords`). */
  words = noView();
  /** Squares to be drawn in this picture. A square counts as drawn when it is recorded, not before (`took`). */
  stale: { square: number; key: string }[] = [];

  constructor(private readonly device: GPUDevice) {
    this.uniform = device.createBuffer({ label: 'sun view', size: VIEW_BYTES + CARRIED_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.squares = SQUARES.map((_, i) => { const b = device.createBuffer({ label: 'sun square', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, new Uint32Array([i, 0, 0, 0])); return b; });
    this.sampler = device.createSampler({ label: 'sun view', compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' });
    this.depth = this.make(1);
    this.off();
  }
  private make(size: number): GPUTexture {
    return this.device.createTexture({ label: 'sun depth', format: 'depth32float', size: [size, size, SQUARES.length], usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  }
  /** Nothing casts a shadow. */
  off(): void { if (this.stale.length || this.on !== false) { this.on = false; this.stale = []; this.words = noView(); this.device.queue.writeBuffer(this.uniform, 0, this.words); } }
  private on?: boolean;

  /** `casters`: for each square what goes into it. `moving`: something among the casters changes with time. `bare`: the join darkens the ground (join.wgsl). */
  write(sun: SunNow, casters: readonly (readonly Caster[])[], moving: string, bare: boolean): void {
    if (casters.every(c => !c.length)) { this.off(); return; }
    if (this.depth.width !== TEXELS) { retire(this.device, this.depth); this.depth = this.make(TEXELS); this.drawn = ['', '', '']; }
    this.on = true;
    const on = (v: V3): V3 => [dot(sun.onView[0]!, v), dot(sun.onView[1]!, v), dot(sun.onView[2]!, v)];
    this.words = viewWords(0, sun.wide, sun.axes, sun.middles, sun.eyeM, on, sun.world, bare); this.device.queue.writeBuffer(this.uniform, 0, this.words);
    this.stale = SQUARES.flatMap((_, square) => {
      let stamp = casters[square]!.length;
      for (const c of casters[square]!) stamp = Math.imul(stamp ^ c.stamp, 16777619) >>> 0;
      const key = `${sun.frame}|${sun.axes.z.join()}|${sun.middles[square]!.join()}|${stamp}|${moving}`;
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
  forget(): void { this.drawn = ['', '', '']; }
  destroy(): void { this.uniform.destroy(); this.depth.destroy(); for (const b of this.squares) b.destroy(); }
}
