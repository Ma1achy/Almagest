/**
 * The lands of cloud/land-kinds and the rock of cloud/rock-look as ground of the engine. The old picture maker laid nested tiles round its camera, each twice as coarse as the
 * last (tiles.ts, bake); here the same broad ground stands on the same lattices, made where it is asked for, and every width a page asks for reads the lattice nearest to it.
 */
import { type V3, dot, len } from '../planet-surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import { HOLDS_TOPS, type HangingRock, hasHanging } from '../hanging.ts';
import type { Painting, SiteMaker } from '../site.ts';
import { type Entry, LANDS as KINDS } from './scenes.ts';
import { LANDS as ROCKS } from '../rock-look/scenes.ts';
import type { Land } from './render.ts';
import { waterTable, wx } from './light.ts';
import { mix, sat, smooth } from './lib.ts';
import { type Out, type Site, blank, reset } from './tiles.ts';

const entryOf = (id: string): Entry | undefined => id.startsWith('kind-') ? KINDS[id.slice(5)] : id.startsWith('rock-') ? ROCKS[id.slice(5)] : undefined;
export const isLandKind = (id: string): boolean => !!entryOf(id);
export const LAND_KINDS: readonly string[] = [...Object.keys(KINDS).map(k => `kind-${k}`), ...Object.keys(ROCKS).map(k => `rock-${k}`)];
/** Finest cell of the old tiles, m, from how the camera stood (draw.ts). */
export function finest(L: Land): number { const c = L.cam, W = L.W ?? 1600, H = L.H ?? 900, half = Math.tan(c.fov * Math.PI / 360), low = Math.min(1.5, Math.max(0.05, Math.atan(half * H / W) - c.pitch * Math.PI / 180)); return L.c0 ?? Math.max(c.up / Math.sin(low) * 2 * half / W * 1.1, 1e-4); }

const BLOCK = 32, KEPT = 3000;
/** Broad ground on the old tiles' lattices: cells of c0 2^k, nodes at whole numbers of them. */
class Broad {
  private readonly blocks = new Map<string, Float64Array>(); private last = ''; private at: Float64Array | null = null;
  readonly L: Land; readonly c0: number;
  constructor(L: Land, c0: number) { this.L = L; this.c0 = c0; }
  node(k: number, i: number, j: number): number {
    const a = Math.floor(i / BLOCK), b = Math.floor(j / BLOCK), key = `${k} ${a} ${b}`;
    if (key !== this.last) {
      let g = this.blocks.get(key);
      if (!g) { if (this.blocks.size > KEPT) this.blocks.delete(this.blocks.keys().next().value!); this.blocks.set(key, g = new Float64Array(BLOCK * BLOCK).fill(NaN)); }
      this.last = key; this.at = g;
    }
    const o = (j - b * BLOCK) * BLOCK + i - a * BLOCK, had = this.at![o]!; if (had === had) return had;
    const c = this.c0 * 2 ** k; return this.at![o] = this.L.base(i * c, j * c, c);
  }
  /** Between four nodes (tiles.ts, read). */
  read(k: number, x: number, y: number): number { const c = this.c0 * 2 ** k, u = x / c, v = y / c, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = this.node(k, i, j), q = this.node(k, i, j + 1); return mix(p + (this.node(k, i + 1, j) - p) * a, q + (this.node(k, i + 1, j + 1) - q) * a, b); }
  /** Smooth, with its slope (tiles.ts, readQ). */
  smooth(k: number, x: number, y: number): { h: number; x: number; y: number } {
    const c = this.c0 * 2 ** k, u = x / c, v = y / c, i = Math.floor(u + 0.5), j = Math.floor(v + 0.5), a = u - i, b = v - j, A = [0.5 * (0.5 - a) ** 2, 0.75 - a * a, 0.5 * (0.5 + a) ** 2], B = [0.5 * (0.5 - b) ** 2, 0.75 - b * b, 0.5 * (0.5 + b) ** 2], D = [a - 0.5, -2 * a, a + 0.5], E = [b - 0.5, -2 * b, b + 0.5];
    let h = 0, X = 0, Y = 0; for (let q = 0; q < 3; q++) for (let p = 0; p < 3; p++) { const g = this.node(k, i + p - 1, j + q - 1); h += A[p]! * B[q]! * g; X += D[p]! * B[q]! * g; Y += A[p]! * E[q]! * g; }
    return { h, x: X / c, y: Y / c };
  }
}
class Place implements Site {
  x = 0; y = 0; z = 0; slope = 0; gx = 0; gy = 0; k = 1; fp = 1; at = 0; z0 = 0; cut = 0; solid = false; up = 1; nx = 0; ny = 0; nz = 1; private X = 0; private Y = 0;
  private readonly hollows = new Map<number, number>(); private readonly rises = new Map<number, number>();
  readonly B: Broad;
  constructor(B: Broad) { this.B = B; }
  level(fp: number): number { return Math.max(0, Math.round(Math.log2(fp / this.B.c0))); }
  set(x: number, y: number, fp: number): void {
    const q = this.B.smooth(this.level(fp), x, y); this.x = this.X = x; this.y = this.Y = y; this.z = this.at = this.z0 = q.h; this.cut = 0; this.gx = q.x; this.gy = q.y; this.slope = Math.hypot(q.x, q.y); this.k = Math.sqrt(1 + this.slope ** 2);
    this.up = this.nz = 1 / this.k; this.nx = -this.gx * this.nz; this.ny = -this.gy * this.nz; this.fp = fp; this.solid = false; this.hollows.clear(); this.rises.clear();
  }
  private broad(x: number, y: number, R: number): number { return this.B.read(Math.max(0, Math.floor(Math.log2(R / this.B.c0)) - 1), x, y); }
  hollow(R: number): number { let v = this.hollows.get(R); if (v === undefined) { const x = this.X, y = this.Y, d = 0.7 * R, b = (p: number, q: number) => this.broad(p, q, R); v = ((b(x + R, y) + b(x - R, y) + b(x, y + R) + b(x, y - R) + b(x + d, y + d) + b(x - d, y + d) + b(x + d, y - d) + b(x - d, y - d)) / 8 - b(x, y)) / R; this.hollows.set(R, v); } return v; }
  rise(R: number): number { let v = this.rises.get(R); if (v === undefined) { const z = this.broad(this.X, this.Y, R); v = 0; for (let i = 0; i < 8; i++) { const a = i * 0.7854; v = Math.max(v, (this.broad(this.X + R * Math.cos(a), this.Y + R * Math.sin(a), R) - z) / R); } this.rises.set(R, v); } return v; }
}
export interface LandPlace extends SiteMaker { land: Land; R: number; lift: number; c0: number }
let held: { id: string; place: LandPlace } | null = null, made: { maps: Entry['maps']; was: unknown } | null = null;
/** One place is held, and the map under it: several stand on one. */
export function landKind(id: string): LandPlace {
  if (held?.id === id) return held.place;
  held = null; const e = entryOf(id)!; if (e.maps && made?.maps !== e.maps) { made = null; made = { maps: e.maps, was: e.maps() }; }
  held = { id, place: placeOf(id, e.make(e.maps ? made!.was : undefined)) };
  return held.place;
}
/** Water stands this much higher than the land has it, m: the engine's own sea lies at 0. */
const LIFT = 60;
/** Blocks and walls of the close scenes, cut small and seen near; and the larger bodies. */
const CLOSE = { side: 2, tops: 0.12 }, WIDE = { side: 16, tops: HOLDS_TOPS };
export const closeRock = (id: string): boolean => id.startsWith('rock-') || id === 'kind-column-coast' || id === 'kind-tafoni';
function placeOf(id: string, L: Land): LandPlace {
  const R = L.R ?? 6371e3, c0 = finest(L), B = new Broad(L, c0), Q = new Place(B), S: Out = blank(), lift = L.water ? LIFT : 0, table = L.water ? waterTable(L.water) : null, steep = L.steep ?? 5, size = closeRock(id) ? CLOSE : WIDE, solid = L.solid && hasHanging(id) ? L.solid : undefined;
  /** Ground with the material's own relief on it (bake, second pass). */
  const open = (x: number, y: number, fp: number): number => { Q.set(x, y, fp); Q.fp = fp * Math.min(Q.k, 4); L.matter(Q, reset(S)); return L.base(x, y, fp) + S.h * Math.min(Q.k, 1.8) / (1 + (Q.k / steep) ** 2); };
  const top = (x: number, y: number): number => Math.max(L.roof?.(x, y) ?? -1e9, L.base(x, y, 0.5) + (L.tall ?? 14));
  const over = (x: number, y: number, h: number, fp: number): number => {
    if (!solid || fp < size.tops) return h; let z = top(x, y) + fp, last = z; if (z <= h) return h;
    for (let i = 0; i < 300; i++) { const c = solid(x, y, z, z - h, fp); if (c <= 0.02 * fp) break; last = z; z -= Math.max(0.7 * c, 0.25 * fp); if (z <= h) return h; }
    for (let k = 0, a = last, b = z; k < 6; k++) { const m = (a + b) / 2; if (solid(x, y, m, m - h, fp) > 0) a = m; else b = m; z = b; } return Math.max(z, h);
  };
  const water = (x: number, y: number) => L.water ? L.water.level(x, y) : -1e9, seen = (o: Painting): void => {
    // What light leaves the ground by its own colour: pores close when wet (render.ts, face).
    const wetter = (v: number) => mix(v, v / (1.777 * (1 - v) + v), S.wet); o.sent[0] = wetter(S.r); o.sent[1] = wetter(S.g); o.sent[2] = wetter(S.b); o.closed = 1 - sat(S.open); o.rough = Math.max(0, S.lost); o.soil = false; o.water = 0; o.warm = 0;
  };
  const hangs: HangingRock | undefined = solid && {
    gap: (x, y, z, fp) => { const h = L.base(x, y, Math.max(fp, c0)); const g = z - lift - h, d = solid(x, y, z - lift, g, fp); return d < g - 1e-6 ? d : Math.abs(g) + 1e-3; }, scale: 0.7, R, from: [0, 0], side: size.side,
    // Only the bodies themselves: where the open ground is what is met, there is no rock.
    range: (x, y) => { const h = L.base(x, y, 0.5); return [h - 1 + lift, top(x, y) + 0.5 + lift]; } };
  return { land: L, R, lift, c0, ...(hangs ? { hangs } : {}),
    flat(d: V3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    height: (x, y, fp) => Math.max(over(x, y, open(x, y, fp), fp), water(x, y)) + lift,
    paint(x, y, z, rise, fp, o, n) {
      z -= lift;
      if (n && solid) { const h = L.base(x, y, Math.max(fp, c0)); Q.set(x, y, fp); solid(x, y, z, z - h, fp); Q.solid = true; Q.z = Q.at = z; Q.up = n[2]; Q.gx = -n[0] / Math.max(n[2], 0.05); Q.gy = -n[1] / Math.max(n[2], 0.05); Q.slope = Math.min(12, Math.hypot(n[0], n[1]) / Math.max(n[2], 0.05)); Q.k = Math.sqrt(1 + Q.slope ** 2); [Q.nx, Q.ny, Q.nz] = n; L.matter(Q, reset(S)); seen(o); return; }
      const w = water(x, y), h = open(x, y, fp), deep = w - h; Q.set(x, y, fp); Q.cut = rise; Q.at = deep > 0 ? h : z; if (Q.slope > 1) Q.z = Q.at; L.matter(Q, reset(S)); seen(o);
      if (deep > 0) {
        // Down through the water and back (render.ts, pool), looked at from above.
        const u = wx(2 * deep), i = u | 0, a = u - i, v = wx(deep), j = v | 0, b = v - j, T = table!.T, W = table!.S, shore = smooth(0, 0.02, deep);
        for (let c = 0; c < 3; c++) { const t = T[i * 3 + c]! * (1 - a) + T[i * 3 + 3 + c]! * a, s = W[j * 3 + c]! * (1 - b) + W[j * 3 + 3 + c]! * b; o.sent[c] = o.sent[c]! * t * 0.9 + 0.54 * s; } o.water = shore; o.closed = 0; return;
      }
      if (L.own) { const e = new Float64Array(3); L.own(Q, e); if (e[0]! > 0.02) o.warm = 850 + 350 * sat(e[0]! / 1.5); }
    } };
}
