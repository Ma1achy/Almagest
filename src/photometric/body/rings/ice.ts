/** The ring that the eye is near to, as single pieces: where they are asked for, and what the trace reads of them (body/ice.wgsl, struct Icy). */
import { noteFault } from '../../../core/spawn';
import { Table } from '../../../engine/table';
import { ICE, pieceTint, type About, type IceKind } from '../../../ice/kinds';
import { iceLaid, type IceMade } from '../../../ice/work';
import { retire } from '../../gpu/retired';
import { atOnce } from '../../slices';
import type { V3 } from '../light';
import type { RingBook } from './book';
import { eclipse } from './shade';

export const IceRows = new Table('ICE', { out: ['x', 'y', 'z', 'ring:u32'], along: ['x', 'y', 'z', 'nodes:u32'], up: ['x', 'y', 'z', 'side:u32'], eye: ['x', 'y', 'z', 'far'], first: ['pieces:u32', 'tree:u32', 'shapes:u32', 'small:u32'], more: ['ropes:u32', 'lamps:u32', 'eta', 'gain'],
  depth: ['drawn', 'whole', 'fill', 'rope'], map: ['wide'], stuff: ['r', 'g', 'b', 'dirt'], creep: ['r', 'g', 'b', 'through'], planet: ['far', 'radius'], cloud: ['r', 'g', 'b'], night: ['r', 'g', 'b', 'goes'], lit: ['r', 'g', 'b'], dark: ['r', 'g', 'b'], crowds: 6, lamp: 6 } as const);
/** Pieces are drawn while the eye is less than this over the ring, m. */
export const NEAR_M = 15000;
/** No finer than this, radians a pixel: in a dense ring they would be millions. The sheet stands for what is smaller. */
export const LEAST = { pixel: 2.3e-3 };
/** Moving pieces are laid again after this long, s; in between they stand. */
const STAND_S = 150;
/** What a ring is made of at a radius, km: Saturn's by its known parts, others by their name, depth and share of ice. */
export function kindAt(name: string, km: number, depth: number, ice: number): IceKind | null {
  if (depth < 3e-3) return null;
  if (name === 'saturn') return km < 74658 ? null : km < 91975 ? 'C' : km < 117510 ? 'B' : km < 122170 ? 'CD' : km < 136780 ? 'A' : null;
  if (name === 'uranus' || name === 'neptune') return 'uranus';
  if (name === 'rock' || name === 'young') return name;
  return ice >= .5 ? depth > 1.2 ? 'B' : depth > .25 ? 'A' : 'C' : ice > 0 ? 'uranus' : 'rock';
}
/** Brings the pieces' light to the sheet's from 250 m to 2.5 km off: measured for each ring by the old maker (swarmviews.py). */
const GAIN: Partial<Record<IceKind, number>> = { A: 1.04, C: 1.09, CD: 1.15, B: .94 };
/** A star over the ring: toward it on the ring's axes, light of a white card square to it, its angular radius. */
export interface IceStar { way: V3; light: V3; width: number }
/** What a frame knows of the ring under the eye. `axes`: two that stand still in its plane and its pole, in the view; the rest is told on them, in the planet's radii. */
export interface IceFrame { book: RingBook; ring: number; ice: number; axes: readonly [V3, V3, V3]; eye: V3; forward: V3; about: About; inv: number; haze: number; stars: readonly IceStar[]; cloud: V3; focal: number; width: number; height: number; time: number }
interface Place { key: string; phi: number; r: number; high: number; heading: number; half: number; far: number; time: number; kind: IceKind; made: Omit<IceMade, 'words'> }
const rgb = (v: ArrayLike<number>) => ({ r: v[0]!, g: v[1]!, b: v[2]! }), xyz = (v: ArrayLike<number>) => ({ x: v[0]!, y: v[1]!, z: v[2]! }), turned = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class RingIce {
  buffer: GPUBuffer;
  /** The buffer is another one: bind again. */
  changed = false;
  making = false;
  private now: Place | null = null; private failed = '';
  constructor(private readonly device: GPUDevice, private readonly again: () => void) { this.buffer = this.room(64); }
  private room(size: number) { return this.device.createBuffer({ label: 'ring ice', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); }
  private take(b: GPUBuffer): void { retire(this.device, this.buffer); this.buffer = b; this.changed = true; }
  get bytes() { return this.buffer.size; }
  /** Pieces are in the picture. */
  get shown() { return this.now !== null; }
  private clear(): void { if (this.now) { this.now = null; this.take(this.room(64)); } }

  /** Writes struct Icy, or leaves it empty where the eye is near no ring. */
  write(f: IceFrame | null, out: Float32Array, row: number): void {
    const S = f?.book.sheets[0]!.sheet;
    if (!f || !S) { this.clear(); return; }
    const R = f.about.radiusM, r = Math.hypot(f.eye[0], f.eye[1]), high = f.eye[2] * R, i = Math.round((r - S.r0) / S.dr);
    if (Math.abs(high) > NEAR_M || i < 0 || i >= S.tau.length) { this.clear(); return; }
    // Its depth and its stones over some 90 km.
    const kinds = S.w.length / S.tau.length, share = new Float64Array(kinds); let depth = 0, n = 0;
    for (let k = Math.max(i - 40, 0); k <= Math.min(i + 40, S.tau.length - 1); k++, n++) { depth += S.tau[k]!; for (let l = 0; l < kinds; l++) share[l]! += S.w[kinds * k + l]!; }
    depth /= n; for (let l = 0; l < kinds; l++) share[l]! /= n;
    const kind = kindAt(f.book.rings.name, r * f.book.rings.km, depth, f.ice); if (!kind) { this.clear(); return; }

    const key = `${f.book.rings.name} ${kind}`, phi = Math.atan2(f.eye[1], f.eye[0]), heading = Math.atan2(f.forward[1], f.forward[0]), wide = Math.atan(Math.hypot(f.width, f.height) / 2 / f.focal), level = Math.sqrt(Math.max(1 - f.forward[2] ** 2, 0));
    // Looking steeply down, the picture holds every way round.
    const half = level < .6 ? Math.PI : Math.min(wide / level + .35, Math.PI), p = this.now?.key === key ? this.now : null, off = phi - (p?.phi ?? phi), moved: V3 = p ? [(r * Math.cos(off) - p.r) * R, r * Math.sin(off) * R, high - p.high] : [0, 0, 0];
    const old = !p || Math.hypot(...moved) > Math.max(25, .3 * Math.abs(high)) || Math.abs(f.time - p.time) > STAND_S || p.half < Math.PI && Math.abs(turned(heading - p.heading)) > p.half - half + .3;
    if (old && !this.making && this.failed !== key) {
      const at = heading - phi, pixel = Math.max(1 / f.focal, LEAST.pixel), far = Math.min(Math.max(2.6 * Math.abs(high), 1.2e4), 3e4); this.making = true;
      iceLaid({ kind, depth, about: f.about, r: r * R, way: 1, t: f.time, want: { eye: [0, 0, high], heading: [Math.cos(at), Math.sin(at)], half, near: 70, pixel, far, fade: [.25, .8] } }).then(({ words, ...made }) => {
        const b = this.room(words.byteLength); this.device.queue.writeBuffer(b, 0, words); this.take(b);
        this.now = { key, phi, r, high, heading, half, far, time: f.time, kind, made }; this.again();
      }, (e: unknown) => { this.failed = key; noteFault('The pieces of a ring could not be laid.', String(e)); }).finally(() => { this.making = false; });
    }
    if (!p) return;

    // Outward, along the orbit, to the pole: the place under the eye when they were laid rides with the ring.
    const c = Math.cos(p.phi), s = Math.sin(p.phi), [a, b, up] = f.axes, turn = (x: number, y: number): V3 => [x * a[0] + y * b[0], x * a[1] + y * b[1], x * a[2] + y * b[2]], here = (v: V3): V3 => [c * v[0] + s * v[1], c * v[1] - s * v[0], v[2]];
    const stars = f.stars.slice(0, 2).map(q => { const open = eclipse(f.eye, q.way, f.inv, q.width, f.haze); return { way: here(q.way), width: q.width, light: q.light.map(x => x * open), bare: q.light }; }), sun = stars[0]; if (!sun) return;
    // What the ring's own stones send back, over white.
    const { channels, white } = f.book.sums, back = channels.map((m, k) => m.reduce((q, x, l) => q + x * (share[l] ?? 0), 0) / Math.max(white[k]!, 1e-9)) as V3, tint = pieceTint(p.kind, back), K = ICE[p.kind], creep = tint.map(x => K.ell * Math.max(1 - 1.3 * Math.max(tint[0] - x, 0), .2));
    // The ring's faces as its pieces see them from eight ways.
    const shows = atOnce(f.book.shows()), up_ = sun.way[2] > 0 ? 1 : -1, face = (side: 0 | 1): V3 => {
      const o: V3 = [0, 0, 0];
      for (const e of [15, 45]) for (const z of [20, 110, 200, 290]) { const h = e * Math.PI / 180, q = z * Math.PI / 180, d: V3 = [Math.cos(h) * Math.cos(q), Math.cos(h) * Math.sin(q), Math.sin(h) * up_ * (side ? -1 : 1)]; shows(r, Math.sin(h), side, d[0] * sun.way[0] + d[1] * sun.way[1] + d[2] * sun.way[2]).forEach((x, m) => { o[m]! += x / 8; }); }
      return o;
    }, m = p.made;
    IceRows.writeSome({ out: { ...xyz(turn(c, s)), ring: f.ring }, along: { ...xyz(turn(-s, c)), nodes: m.nodes }, up: { ...xyz(up), side: m.side }, eye: { x: moved[0], y: moved[1], z: high, far: p.far }, first: { pieces: m.at.pieces, tree: m.at.tree, shapes: m.at.shapes, small: m.at.small }, more: { ropes: m.at.ropes, lamps: stars.length, eta: K.eta, gain: GAIN[p.kind] ?? 1 },
      depth: { drawn: m.spot.words[0]!, whole: m.spot.depth * m.spot.fill, fill: m.spot.fill, rope: K.lam }, map: { wide: m.wide }, stuff: { ...rgb(tint), dirt: K.dirt }, creep: { ...rgb(creep), through: K.trans }, planet: { far: p.r * R, radius: R }, cloud: rgb(f.cloud), night: { ...rgb([.012, .0105, .0075].map((x, q) => x * sun.bare[q]!)), goes: .6 }, lit: rgb(face(0)), dark: rgb(face(1)),
      crowds: Float32Array.from({ length: 24 }, (_, q) => m.spot.crowds[q] ?? 1), lamp: Float32Array.from([0, 1].flatMap(k => { const q = stars[k]; return q ? [...q.way, q.width, ...q.light, 0, ...q.bare, 0] : new Array<number>(12).fill(0); })) }, out, row);
  }
  destroy(): void { this.buffer.destroy(); }
}
