// source: cloud/land-kinds, cloud/rock-look
import { brightnessTemperatureK, planckUm } from '../../../../core/physics/light/planck';
import { exitanceWm2 } from '../../../../core/physics/light/stellar';
import { BoundedMap } from '../../../../core/memory/cache';
import { type Vector3, dot, len, unit } from '../../surfaces/core.ts';
import { EAST, NORTH, PLACE } from '../landforms/scene.ts';
import { HOLDS_TOPS, type HangingRock, hasHanging } from '../hanging.ts';
import type { Painting, SiteMaker } from '../site.ts';
import { type Entry, LANDS as KINDS } from './scenes.ts';
import { LANDS as ROCKS } from '../rock-look/scenes.ts';
import type { Land } from './render.ts';
import { waterTable, lengthIndex } from './light.ts';
import { mix, sat, smooth } from './lib.ts';
import { standingWater } from './standing.ts';
import { risingSteam } from './steam.ts';
import { Exposed } from './exposed.ts';
import { type Out, type Site, blank, exposing, reset } from './tiles.ts';

const entryOf = (id: string): Entry | undefined => id.startsWith('kind-') ? KINDS[id.slice(5)] : id.startsWith('rock-') ? ROCKS[id.slice(5)] : undefined;
export const isLandKind = (id: string): boolean => !!entryOf(id);
export const LAND_KINDS: readonly string[] = [...Object.keys(KINDS).map(k => `kind-${k}`), ...Object.keys(ROCKS).map(k => `rock-${k}`)];
export function finest(L: Land): number { const c = L.cam, W = L.W ?? 1600, H = L.H ?? 900, half = Math.tan(c.fov * Math.PI / 360), low = Math.min(1.5, Math.max(0.05, Math.atan(half * H / W) - c.pitch * Math.PI / 180)); return L.c0 ?? Math.max(c.up / Math.sin(low) * 2 * half / W * 1.1, 1e-4); }

// source: 32 MiB mobile ledger / three / eight workers, split between two neighbourhoods of 32 by 32 doubles.
export const BLOCK = 32, KEPT = 64;
// source: a page of 64 texels and the ground read round it lie over at most four blocks each way, at each level of width
const ACROSS = 4;
interface Block { readonly nodes: Float64Array; k: number; at: number; a: number; b: number }
class Broad {
  private readonly levels: (Block | undefined)[][] = [];
  private readonly kept: Block[] = [];
  private next = 0;
  private readonly widths: number[] = [];
  readonly L: Land; readonly c0: number;
  constructor(L: Land, c0: number) { this.L = L; this.c0 = c0; }
  widthM(k: number): number { return this.widths[k] ??= this.c0 * 2 ** k; }
  private block(k: number, a: number, b: number): Float64Array {
    const at = (a & ACROSS - 1) + ACROSS * (b & ACROSS - 1), had = this.levels[k]?.[at];
    return had && had.a === a && had.b === b ? had.nodes : this.fresh(k, at, a, b, had);
  }
  private fresh(k: number, at: number, a: number, b: number, had?: Block): Float64Array {
    let block = had;
    if (!block && this.kept.length < KEPT) this.kept.push(block = { nodes: new Float64Array(BLOCK * BLOCK), k, at, a, b });
    if (!block) {
      block = this.kept[this.next]!;
      this.next = (this.next + 1) % KEPT;
      this.levels[block.k]![block.at] = undefined;
    }
    Object.assign(block, { k, at, a, b });
    (this.levels[k] ??= [])[at] = block;
    return block.nodes.fill(NaN);
  }
  private make(nodes: Float64Array, o: number, k: number, i: number, j: number): number {
    const c = this.widthM(k); return nodes[o] = this.L.base(i * c, j * c, c);
  }
  node(k: number, i: number, j: number): number {
    const a = Math.floor(i / BLOCK), b = Math.floor(j / BLOCK), nodes = this.block(k, a, b), o = (j - b * BLOCK) * BLOCK + i - a * BLOCK, had = nodes[o]!;
    return had === had ? had : this.make(nodes, o, k, i, j);
  }
  read(k: number, x: number, y: number): number {
    const c = this.widthM(k), u = x / c, v = y / c, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j;
    const a = Math.floor(i / BLOCK), b = Math.floor(j / BLOCK), m = i - a * BLOCK, n = j - b * BLOCK;
    let p: number, q: number, r: number, w: number;
    if (m < BLOCK - 1 && n < BLOCK - 1) {
      const nodes = this.block(k, a, b), o = n * BLOCK + m;
      p = nodes[o]!; r = nodes[o + 1]!; q = nodes[o + BLOCK]!; w = nodes[o + BLOCK + 1]!;
      if (p !== p) p = this.make(nodes, o, k, i, j);
      if (r !== r) r = this.make(nodes, o + 1, k, i + 1, j);
      if (q !== q) q = this.make(nodes, o + BLOCK, k, i, j + 1);
      if (w !== w) w = this.make(nodes, o + BLOCK + 1, k, i + 1, j + 1);
    } else { p = this.node(k, i, j); q = this.node(k, i, j + 1); r = this.node(k, i + 1, j); w = this.node(k, i + 1, j + 1); }
    return mix(p + (r - p) * s, q + (w - q) * s, t);
  }
  smooth(k: number, x: number, y: number): { h: number; x: number; y: number } {
    const c = this.widthM(k), u = x / c, v = y / c, i = Math.floor(u + 0.5), j = Math.floor(v + 0.5), a = u - i, b = v - j, A = [0.5 * (0.5 - a) ** 2, 0.75 - a * a, 0.5 * (0.5 + a) ** 2], B = [0.5 * (0.5 - b) ** 2, 0.75 - b * b, 0.5 * (0.5 + b) ** 2], D = [a - 0.5, -2 * a, a + 0.5], E = [b - 0.5, -2 * b, b + 0.5];
    let h = 0, X = 0, Y = 0; for (let q = 0; q < 3; q++) for (let p = 0; p < 3; p++) { const g = this.node(k, i + p - 1, j + q - 1); h += A[p]! * B[q]! * g; X += D[p]! * B[q]! * g; Y += A[p]! * E[q]! * g; }
    return { h, x: X / c, y: Y / c };
  }
}
class Place implements Site {
  x = 0; y = 0; z = 0; slope = 0; gx = 0; gy = 0; k = 1; fp = 1; at = 0; z0 = 0; cut = 0; solid = false; up = 1; nx = 0; ny = 0; nz = 1; private X = 0; private Y = 0; private own = 0;
  private readonly hollows = new Map<number, number>(); private readonly rises = new Map<number, number>();
  readonly B: Broad;
  constructor(B: Broad) { this.B = B; }
  level(fp: number): number { return Math.max(0, Math.round(Math.log2(fp / this.B.c0))); }
  set(x: number, y: number, fp: number, texelM = fp): void {
    this.own = this.level(texelM); const q = this.B.smooth(this.own, x, y); this.x = this.X = x; this.y = this.Y = y; this.z = this.at = this.z0 = q.h; this.cut = 0; this.gx = q.x; this.gy = q.y; this.slope = Math.hypot(q.x, q.y); this.k = Math.sqrt(1 + this.slope ** 2);
    this.up = this.nz = 1 / this.k; this.nx = -this.gx * this.nz; this.ny = -this.gy * this.nz; this.fp = fp; this.solid = false; this.hollows.clear(); this.rises.clear();
  }
  // a texel reads no finer ground than its own, however narrow the hollow: finer nodes lie far apart there, each in a block of its own
  private broadLevel(R: number): number { return Math.max(this.own, Math.floor(Math.log2(R / this.B.c0)) - 1); }
  hollow(R: number): number { let v = this.hollows.get(R); if (v === undefined) { const { X: x, Y: y, B } = this, d = 0.7 * R, k = this.broadLevel(R), b = (p: number, q: number) => B.read(k, p, q); v = ((b(x + R, y) + b(x - R, y) + b(x, y + R) + b(x, y - R) + b(x + d, y + d) + b(x - d, y + d) + b(x + d, y - d) + b(x - d, y - d)) / 8 - b(x, y)) / R; this.hollows.set(R, v); } return v; }
  rise(R: number): number { let v = this.rises.get(R); if (v === undefined) { const k = this.broadLevel(R), z = this.B.read(k, this.X, this.Y); v = 0; for (let i = 0; i < 8; i++) { const a = i * 0.7854; v = Math.max(v, (this.B.read(k, this.X + R * Math.cos(a), this.Y + R * Math.sin(a)) - z) / R); } this.rises.set(R, v); } return v; }
}
export interface LandPlace extends SiteMaker { land: Land; R: number; lift: number; c0: number; broad: Broad }
const places = new BoundedMap<string, LandPlace>(2, { onEvict: (_, id) => entryOf(id)?.cache?.clear() });
export const heldPlaces = () => places as ReadonlyMap<string, LandPlace> & { readonly limit: number };
export function landKind(id: string): LandPlace {
  return places.getOrMake(id, () => placeOf(id, entryOf(id)!.make()));
}
// source: the old pictures count light in the sunlight that falls on the ground; Planck 1901, the heat that sends so much of it at the red end
const RED_UM = 0.62, SUN_K = 5772;
export function glowK(red: number, sunWm2 = 1361): number {
  return red > 0 ? brightnessTemperatureK(RED_UM, red * Math.PI * planckUm(RED_UM, SUN_K) * sunWm2 / exitanceWm2(SUN_K)) : 0;
}
export const LIFT_M = 60;
const CLOSE = { side: 2, tops: 0.12 }, WIDE = { side: 16, tops: HOLDS_TOPS };
export const closeRock = (id: string): boolean => id.startsWith('rock-') || id === 'kind-column-coast' || id === 'kind-tafoni';
function placeOf(id: string, L: Land): LandPlace {
  const R = L.R ?? 6371e3, c0 = finest(L), B = new Broad(L, c0), Q = new Place(B), S: Out = blank(), lift = L.water ? LIFT_M : 0, table = L.water ? waterTable(L.water) : null, steep = L.steep ?? 5, size = closeRock(id) ? CLOSE : WIDE, solid = L.solid && hasHanging(id) ? L.solid : undefined;
  const soils = L.soils && new Exposed(L.soils);
  // source: cloud/rock-look land-kinds/render.ts face, the slope of the stuff over the slope of the body it lies on
  const bumped = (x: number, y: number, z: number, fp: number, n: Vector3): Vector3 => {
    const e = Math.max(0.7 * fp, 2e-5);
    const height = (a: number, b: number, c: number) => {
      Q.x = x + a; Q.y = y + b; Q.z = Q.at = z + c;
      L.matter(Q, reset(S));
      return S.h;
    };
    const rise: Vector3 = [height(e, 0, 0), height(0, e, 0), height(0, 0, e)], h = height(0, 0, 0);
    for (const k of [0, 1, 2] as const) rise[k] = (rise[k] - h) / e;
    const out = dot(rise, n);
    return unit([0, 1, 2].map(k => n[k]! - rise[k]! + out * n[k]!) as Vector3);
  };
  const open = (x: number, y: number, fp: number, heightOnly = true, texelM = fp): number => { Q.set(x, y, fp, texelM); Q.fp = fp * Math.min(Q.k, 4); L.matter(Q, reset(S), heightOnly); return L.base(x, y, fp) + S.h * Math.min(Q.k, 1.8) / (1 + (Q.k / steep) ** 2); };
  const top = (x: number, y: number): number => Math.max(L.roof?.(x, y) ?? -1e9, L.base(x, y, 0.5) + (L.tall ?? 14));
  const over = (x: number, y: number, h: number, fp: number): number => {
    if (!solid || fp < size.tops) return h; let z = top(x, y) + fp, last = z; if (z <= h) return h;
    for (let i = 0; i < 300; i++) { const c = solid(x, y, z, z - h, fp); if (c <= 0.02 * fp) break; last = z; z -= Math.max(0.7 * c, 0.25 * fp); if (z <= h) return h; }
    for (let k = 0, a = last, b = z; k < 6; k++) { const m = (a + b) / 2; if (solid(x, y, m, m - h, fp) > 0) a = m; else b = m; z = b; } return Math.max(z, h);
  };
  const standing = L.water && standingWater(L, L.water, lift);
  const shoreShare = (depthM: number) => smooth(0, 0.02, depthM);
  const water = (x: number, y: number) => L.water ? L.water.level(x, y) : -1e9, seen = (o: Painting): void => {
    const wetter = (v: number) => mix(v, v / (1.777 * (1 - v) + v), S.wet); o.sent[0] = wetter(S.r); o.sent[1] = wetter(S.g); o.sent[2] = wetter(S.b); o.closed = 1 - sat(S.open); o.rough = Math.max(0, S.lost); o.matte = S.a * (1 - 0.7 * S.wet); o.soil = false; o.water = 0; o.warm = 0;
  };
  const hangs: HangingRock | undefined = solid && {
    gap: (x, y, z, fp) => { const h = L.base(x, y, Math.max(fp, c0)); const g = z - lift - h, d = solid(x, y, z - lift, g, fp); return d < g - 1e-6 ? d : Math.abs(g) + 1e-3; }, scale: 0.7, R, from: [0, 0], side: size.side,
    range: (x, y) => { const h = L.base(x, y, 0.5); return [h - 1 + lift, top(x, y) + 0.5 + lift]; } };
  return { land: L, R, lift, c0, broad: B, ...(hangs ? { hangs } : {}), ...standing && { standing }, ...L.deadTrees && { deadTrees: L.deadTrees }, ...L.steam && { steam: risingSteam(L.steam, lift) },
    flat(d: Vector3) { const l = len(d); return [dot(d, EAST) * R / l, dot(d, NORTH) * R / l, dot(d, PLACE) > 0]; },
    ...L.water && { waterShare: (x: number, y: number, fp: number) => shoreShare(water(x, y) - open(x, y, fp)) },
    ...soils && { soils: { names: [...soils.names], sample: () => S.part, wet: () => S.wet, exposed: (x, y, fp) => exposing(soils, () => over(x, y, open(x, y, fp, false), fp)) + lift } },
    within: (x, y, fp, texelM) => over(x, y, open(x, y, fp, true, texelM), fp) + lift,
    bed: (x, y, fp) => over(x, y, open(x, y, fp), fp) + lift,
    height: (x, y, fp) => Math.max(over(x, y, open(x, y, fp), fp), water(x, y)) + lift,
    dressed: (x, y, fp, o) => exposing(soils, () => {
      const h = open(x, y, fp, false), z = over(x, y, h, fp);
      if (solid && z > h) {
        // source: the top of what hangs over is level for the stuff on it
        solid(x, y, z, z - h, fp);
        Object.assign(Q, { solid: true, z, at: z, up: 1, gx: 0, gy: 0, slope: 0, k: 1, nx: 0, ny: 0, nz: 1 });
        L.matter(Q, reset(S));
      }
      seen(o);
      return z + lift;
    }),
    paint: (x, y, z, rise, fp, o, n) => exposing(soils, () => {
      z -= lift;
      if (n && solid) { const h = L.base(x, y, Math.max(fp, c0)); Q.set(x, y, fp); solid(x, y, z, z - h, fp); Q.solid = true; Q.z = Q.at = z; Q.up = n[2]; Q.gx = -n[0] / Math.max(n[2], 0.05); Q.gy = -n[1] / Math.max(n[2], 0.05); Q.slope = Math.min(12, Math.hypot(n[0], n[1]) / Math.max(n[2], 0.05)); Q.k = Math.sqrt(1 + Q.slope ** 2); [Q.nx, Q.ny, Q.nz] = n; o.facing = bumped(x, y, z, fp, n); L.matter(Q, reset(S)); seen(o); return; }
      const w = water(x, y), h = open(x, y, fp), deep = w - h; Q.set(x, y, fp); Q.cut = rise; Q.at = deep > 0 ? h : z; if (Q.slope > 1) Q.z = Q.at; L.matter(Q, reset(S)); seen(o);
      if (deep > 0) {
        const u = lengthIndex(2 * deep), i = u | 0, a = u - i, v = lengthIndex(deep), j = v | 0, b = v - j, T = table!.T, W = table!.S, shore = shoreShare(deep);
        for (let c = 0; c < 3; c++) { const t = T[i * 3 + c]! * (1 - a) + T[i * 3 + 3 + c]! * a, s = W[j * 3 + c]! * (1 - b) + W[j * 3 + 3 + c]! * b; o.sent[c] = o.sent[c]! * t * 0.9 + 0.54 * s; } o.water = shore; o.closed = 0; return;
      }
      if (L.own) { const e = new Float64Array(3); L.own(Q, e); o.warm = glowK(e[0]!, L.sunWm2); }
    }) };
}
