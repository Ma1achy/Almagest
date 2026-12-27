/**
 * Those that swim in a drop of pond or sea water: bacteria and whip-bearers. The pages hold what stays (pond.ts, sea.ts); these are drawn over them for each moment of the clock, moved by motion.ts. The old makers
 * draw a pool of them once, each as the light it adds to the dark picture, blurred for its depth; a picture then lays that light down where they are. At the clock's zero they are where the old pictures have them.
 */
import type { Moment } from '../../../universe/time/clock';
import { phase, rate } from '../../../universe/time/clock';
import { Things } from './life';
import { Swimmer, nowOf } from '../motion';
import { u01 } from '../noise';
import { POND_VIEW, pondLife, swims, type Dweller } from '../ground/pond';
import { View } from '../view/scope';
import { seaLife } from '../ground/sea';
import { toHalf } from '../../young-disc/belts/jet';

export type RoomName = 'pond' | 'grazer' | 'pasture' | 'box';
export const isRoom = (s: string): s is RoomName => s === 'pond' || s === 'grazer' || s === 'pasture' || s === 'box';
export interface Optics { na: number; planes: number; deep: number; seed: number; gain: number; lift: number }
const lifeOf = (room: RoomName): { life: Dweller[]; view: Optics } => { if (room !== 'pond') return seaLife(room); const { put, many } = pondLife(); return { life: [...put, ...many], view: POND_VIEW }; };
export const opticsOf = (room: RoomName): Optics => room === 'pond' ? POND_VIEW : seaLife(room).view;

/** Of each depth: so many whip-bearers of different size, each at so many beats of its whips, and so many bacteria. */
const POOL = { whips: 6, beats: 8, rods: 6 } as const, EACH = POOL.whips * POOL.beats + POOL.rods, SHEET_W = 2048;
/** The whips' beat, turns a second (pond.wgsl of the old sketch: 40 radians). */
const BEAT = rate(2 * Math.PI / 40);
const SIZES = { whip: [5, 14], rod: [1.2, 3.2] } as const, middle = (kind: 'whip' | 'rod', i: number) => { const [lo, hi] = SIZES[kind]; return lo + (hi - lo) * (i + 0.5) / POOL[`${kind}s`]; };
/** Distances from the plane of focus, um, that a room's planes have. */
function depths(o: Optics): number[] { const v = Array.from({ length: o.planes }, (_, i) => Math.abs(-o.deep + i * 2 * o.deep / (o.planes - 1))); return [...new Set(v.map(x => +x.toFixed(6)))].sort((a, b) => a - b); }
/** Half-float light in red, green and blue, and where each of the pool lies: corner and size in texels; its middle on its own axes and size of a texel, um; what it measures, um. */
export interface Pool { texels: Uint16Array<ArrayBuffer>; w: number; h: number; at: Float32Array<ArrayBuffer> }
/** Pixels of a picture for which a pool is made, um: a pool serves up to twice as wide ones. */
export const poolFor = (px: number): number => 2 ** Math.max(-4, Math.floor(Math.log2(px)));
export function poolOf({ room, px }: { room: RoomName; px: number }): Pool {
  const o = opticsOf(room), made: { d: Float64Array; w: number; h: number; at: number[] }[] = [];
  for (const z of depths(o)) {
    const wide = new View({ field: 1, w: 1, h: 1, cx: 0, cy: 0 }, o.na, 1).psf(z, 0.55), p = Math.max(px, 0.8 * wide), rim = 3.5 * wide + 2 * p;
    const one = (kind: 'whip' | 'rod', i: number, beat: number) => {
      const s = middle(kind, i), [x0, x1, y1] = kind === 'whip' ? [-0.6 * s, 2.15 * s, 0.86 * s] : [-0.55 * s, 0.55 * s, 0.4], w = Math.ceil((x1! - x0! + 2 * rim) / p), h = Math.ceil(2 * (y1! + rim) / p), cx = (x0! + x1!) / 2, v = new View({ field: w * p, w, h, cx, cy: 0 }, o.na, 1), th = new Things(v, o.seed);
      v.z[0] = z; th.beat = beat - 6 * u01(o.seed, 900 + i, 3); th.put(kind, 0, 0, 0, s, z, 900 + i);
      const { T, D } = v.sums('dark'); made.push({ d: D.map((q, k) => Math.max(0, q) * T[k]! ** 1.2), w, h, at: [cx, p, s] });
    };
    for (let i = 0; i < POOL.whips; i++) for (let b = 0; b < POOL.beats; b++) one('whip', i, 2 * Math.PI * b / POOL.beats);
    for (let i = 0; i < POOL.rods; i++) one('rod', i, 0);
  }
  // On shelves, in the order made: neighbours are about as tall as one another.
  let x = 0, y = 0, tall = 0; const seat = made.map(m => { if (x + m.w > SHEET_W) { x = 0; y += tall; tall = 0; } const s = [x, y]; x += m.w; tall = Math.max(tall, m.h); return s; });
  const w = SHEET_W, h = Math.max(1, y + tall), texels = new Uint16Array(4 * w * h), at = new Float32Array(8 * made.length), one = toHalf(1);
  made.forEach((m, i) => { const [X, Y] = seat[i]!; for (let j = 0; j < m.h; j++) for (let k = 0; k < m.w; k++) { const q = 4 * ((Y! + j) * w + X! + k), s = 3 * (j * m.w + k); for (let b = 0; b < 3; b++) texels[q + b] = toHalf(m.d[s + b]!); texels[q + 3] = one; } at.set([X!, Y!, m.w, m.h, ...m.at, 0], 8 * i); });
  return { texels, w, h, at };
}

/** Floats of one that is drawn: its middle from the view's middle, and its long axis, times a texel's width, in widths of the view; its corner and size among the texels; its strength. */
export const ONE = 12;
interface Swimming { s: Swimmer; x: number; y: number; first: number; size: number; whip: boolean; beat: number }
export class Swarm {
  private readonly all: Swimming[];
  constructor(readonly room: RoomName, /** The one the way inward ends in stays where it is. */ held?: { x: number; y: number }) {
    const { life, view } = lifeOf(room), deep = depths(view), planes = Array.from({ length: view.planes }, (_, i) => -view.deep + i * 2 * view.deep / (view.planes - 1)), n = { whip: 0, rod: 0 };
    this.all = life.flatMap(([kind, x, y, a, size, z, k]) => {
      if (!swims(kind) || held && Math.hypot(x - held.x, y - held.y) < 1e-3) return [];
      let at = 0; planes.forEach((v, i) => { if (Math.abs(v - z) < Math.abs(planes[at]! - z)) at = i; });
      const plane = deep.indexOf(+Math.abs(planes[at]!).toFixed(6)), [lo, hi] = SIZES[kind], s = size || lo + (hi - lo) * u01(view.seed, k, 90), i = Math.min(POOL[`${kind}s`] - 1, Math.floor((s - lo) / (hi - lo) * POOL[`${kind}s`]));
      return [{ s: new Swimmer(kind, 7919 * (n[kind]++ + 1) + k, a), x, y, first: plane * EACH + (kind === 'whip' ? i * POOL.beats : POOL.whips * POOL.beats + i), size: s, whip: kind === 'whip', beat: 6 * u01(view.seed, k, 3) / (2 * Math.PI) }];
    });
  }
  get most(): number { return this.all.length; }
  /** Those in a view about x, y (um) that reaches `reach` um, at a moment. Answers how many there are. */
  see(t: Moment, pool: Pool, view: { x: number; y: number; field: number; reach: number; px: number }, strength: number, out: Float32Array, from: number): number {
    const beat = phase(t, BEAT), now = nowOf(t); let n = 0;
    for (const q of this.all) {
      const r = q.s.run(now), far = view.reach + 60; let x = q.x + 1e6 * r.x - view.x, y = q.y + 1e6 * r.y - view.y; if (Math.abs(x) > far || Math.abs(y) > far) continue;
      const [jx, jy] = q.s.shaken(now, view.px * 1e-6); x += 1e6 * jx; y += 1e6 * jy;
      const o = 8 * (q.first + (q.whip ? Math.floor((beat + q.beat) * POOL.beats) % POOL.beats : 0)), at = pool.at, k = q.size / at[o + 6]!, c = Math.cos(r.a), i = Math.sin(r.a), g = at[o + 5]! * k / view.field, cx = at[o + 4]! * k, to = from + ONE * n++;
      out[to] = (x + cx * c) / view.field; out[to + 1] = (y + cx * i) / view.field; out[to + 2] = c * g; out[to + 3] = i * g; out[to + 4] = at[o]!; out[to + 5] = at[o + 1]!; out[to + 6] = at[o + 2]!; out[to + 7] = at[o + 3]!; out[to + 8] = strength;
    }
    return n;
  }
}
