/**
 * Planetary nebulae in the live march: which of a galaxy's ~24,000 are prims
 * of their own from here, how the rest keep their light, and the maps of
 * those near enough to show a shape (built in a worker).
 */
import { nebulaUnit } from '../spectra';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { planetaryNebulae, PN_FLOATS } from '../physics/planetary/population';
import { drawNebula, globules, GLOBULES_MAX } from '../physics/planetary/shape';
import { VT_PN_ROWS, VtPrimKind } from './layout';
import { PN_COARSE, type PnTexels } from './pn-map';
import { fineCentre, type VtPrimSource } from './prims';
import { NEBULAE_AT, type VtTiles } from './tiles';

type V3 = [number, number, number];
/** Nebulae drawn one by one, over all the scene's galaxies, and the groups that carry the rest. */
export const PN_SINGLES = 1024, PN_GROUPS = 512;
const PN_MAX = PN_SINGLES + PN_GROUPS;
/** Rms and outer radius over the catalogue radius until the map says better [M on 40 draws: rms 0.35-1.58, median 0.85]. */
const RMS = 0.85, OUTER = 1;
/** A map cannot reach past this many catalogue radii (ansae and all) [M on 400 draws: 1.1-6.3]. */
export const PN_REACH = 7;
/** Atlas room: maps by size (n x n directions, m radii), and the radius in pixels that wants one (2: before the march, from 3 on, shows it). One large and four small stand side by side. */
const SIZES = [{ n: 160, m: 60, px: 60, at: [[0, 0]] }, { n: 96, m: 40, px: 2, at: [[162, 0], [260, 0], [162, 98], [260, 98]] }] as const;
export const PN_ATLAS = [358, 196, 60] as const;
/** Where each map sits in the atlas. */
export const pnSlots = () => SIZES.flatMap(({ n, m, at }) => at.map(([x, y]) => ({ x, y, n, m })));

/** Where the coarse copy of slot i sits: behind the small maps (PN_COARSE in pn-march.wgsl). */
export const coarseAt = (i: number) => [162 + 34 * i, 0, 40] as const;

/** The sky grid of one nebula's globules: PN_CELLS squared cells and a list of PN_LISTED places (pn-march.wgsl). */
const CELLS = 40, LISTED = 6144;
export const PN_GLOBULE_ROWS = 2 + CELLS * CELLS / 4 + LISTED / 4 + 3 * GLOBULES_MAX;
/** Rows all nebulae need: their own, then the globules. */
export const PN_TABLE_ROWS = VT_PN_ROWS * PN_MAX + PN_GLOBULE_ROWS;
/** Radius in pixels of the smallest nebula whose globules are drawn one by one. */
const GLOBULES_FROM = 90;
/**
 * The globules of nebula `id` as the march reads them, for an eye at `eye` (from the nebula's centre, in its outer radii) and
 * a pixel of `pix` per unit distance. Those too small to be resolved stay in the nebula's own light, and join it gradually.
 */
let held: { id: number } & ReturnType<typeof globules> = { id: -1, list: [], share: 0 };
export function globuleRows(id: number, eye: V3, pix: number): Float32Array | null {
  if (held.id !== id) held = { id, ...globules(drawNebula(id)) };
  const { list, share } = held, out = new Float32Array(4 * PN_GLOBULE_ROWS);
  if (!list.length) return null;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map(x => x / l) as V3; };
  const f = unit(eye.map(x => -x)), a = unit(Math.abs(f[2]) < 0.9 ? [f[1], -f[0], 0] : [0, f[2], -f[1]]), b: V3 = [f[1] * a[2] - f[2] * a[1], f[2] * a[0] - f[0] * a[2], f[0] * a[1] - f[1] * a[0]];
  const half = 1.6, cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []), base = 4 * (2 + CELLS * CELLS / 4 + LISTED / 4);
  let drawn = 0;
  list.forEach((g, k) => {
    const to = g.at.map((x, i) => x - eye[i]!), dist = Math.hypot(...to), px = pix * dist, seen = Math.min(1, Math.max(0, (g.size / px - 0.7) / 0.8));
    if (!seen) return;
    drawn += seen * g.light;
    out.set([...g.at, g.size, ...g.tail, g.long, share * seen * g.light, g.stretch, g.bend, g.seed], base + 12 * k);
    // Where the ray through it passes nearest the star, and through the end of its tail.
    const place = (p: number[]) => { const w = unit(p.map((x, i) => x - eye[i]!)), d = dot(p, w), n = p.map((x, i) => x - w[i]! * d); return [dot(n, a), dot(n, b)] as const; };
    const [x0, y0] = place([...g.at]), [x1, y1] = place(g.at.map((x, i) => x + g.tail[i]! * g.long)), room = 3 * g.size + 2 * px;
    const cell = (x: number) => Math.floor((x / half * 0.5 + 0.5) * CELLS), steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (half / CELLS)));
    const mine = new Set<number>();
    for (let s = 0; s <= steps; s++) {
      const x = x0 + (x1 - x0) * s / steps, y = y0 + (y1 - y0) * s / steps;
      for (let j = Math.max(0, cell(y - room)); j <= Math.min(CELLS - 1, cell(y + room)); j++) for (let i = Math.max(0, cell(x - room)); i <= Math.min(CELLS - 1, cell(x + room)); i++) mine.add(j * CELLS + i);
    }
    for (const c of mine) if (cells[c]!.length < 15) cells[c]!.push(k);
  });
  if (!drawn) return null;
  out.set([...a, share * drawn, ...b, half]);
  let at = 0;
  cells.forEach((c, i) => {
    const n = Math.min(c.length, LISTED - at);
    out[8 + i] = 16 * at + n;
    for (let k = 0; k < n; k++) out[8 + CELLS * CELLS + at++] = c[k]!;
  });
  return out;
}

export interface PnGalaxy { count: number; data: Float32Array; ids: Uint32Array; pc: number; unit: [number, number, number] }
export function pnGalaxy(ctx: GalaxyStructureContext): PnGalaxy | null {
  if (!ctx.gas || ctx.params.scaffoldOnly || ctx.params.smallNebulae === false) return null;
  const p = planetaryNebulae(ctx);
  return p.count ? { ...p, pc: 1000 * ctx.gas.kpcPerUnit, unit: nebulaUnit() } : null;
}

export interface PnChoice {
  /** Nebulae with a prim of their own, brightest on the sky first. */
  singles: Uint32Array;
  /** Share of its light that each of them shows itself; the rest is in the groups. */
  shown: Float32Array;
  /** Sums over the rest by place: x, y, z, rms size (scene units), then the four lights in erg/s and Lsun. */
  groups: Float64Array;
  /** Distance from the eye to the nearest single, or to the nearest nebula where there is none. */
  near: number;
}
/** Diameter in pixels below which a nebula is part of its group, and from which on it is all its own. Unresolved ones near the eye stay: they are dots. */
const PN_OWN = [0.1, 0.3] as const;
/** The nebulae brightest from `eye` one by one, but for those far smaller than a pixel (`pix`: its width per unit distance), the rest summed in cells of a 32 x 32 x 5 grid. No light is dropped. */
export function choosePn(g: PnGalaxy, eye: V3, singles: number, groups: number, pix = 0): PnChoice {
  const D = PN_FLOATS, flux = new Float64Array(g.count);
  for (let i = 0; i < g.count; i++) {
    const o = i * D, d2 = (g.data[o]! - eye[0]) ** 2 + (g.data[o + 1]! - eye[1]) ** 2 + (g.data[o + 2]! - eye[2]) ** 2;
    flux[i] = (g.data[o + 4]! + g.data[o + 5]!) / (d2 + 1e-12);
  }
  const order = Uint32Array.from({ length: g.count }, (_, i) => i);
  const most = Math.min(singles, g.count);
  if (most < g.count) order.sort((a, b) => flux[b]! - flux[a]!);
  const share = (i: number) => {
    const o = i * D, px = 2 * g.data[o + 3]! / g.pc / (pix * Math.hypot(g.data[o]! - eye[0], g.data[o + 1]! - eye[1], g.data[o + 2]! - eye[2])), t = pix > 0 ? Math.min(1, Math.max(0, (px - PN_OWN[0]) / (PN_OWN[1] - PN_OWN[0]))) : 1;
    return t * t * (3 - 2 * t);
  };
  const own: number[] = [], shown: number[] = [], rest: number[] = [], left: number[] = [];
  order.forEach((i, k) => { const s = k < most ? share(i) : 0; if (s > 0) { own.push(i); shown.push(s); } if (s < 1) { rest.push(i); left.push(1 - s); } });
  let half = 1e-6, high = 1e-6;
  for (const i of rest) { const o = i * D; half = Math.max(half, Math.abs(g.data[o]!), Math.abs(g.data[o + 1]!)); high = Math.max(high, Math.abs(g.data[o + 2]!)); }
  const cells = new Map<number, number[]>();
  // Cells halve in number until they fit.
  for (let n = 32; ; n = n >> 1) {
    cells.clear();
    for (let k = 0; k < rest.length; k++) {
      const o = rest[k]! * D, at = (a: number, h: number, m: number) => Math.min(m - 1, Math.floor((g.data[o + a]! / h + 1) / 2 * m));
      const key = (at(2, high, n > 4 ? 5 : 1) * n + at(1, half, n)) * n + at(0, half, n), c = cells.get(key);
      if (c) c.push(k); else cells.set(key, [k]);
    }
    if (cells.size <= groups || n === 1) break;
  }
  const out = new Float64Array(8 * cells.size);
  let c = 0;
  for (const list of cells.values()) {
    const s = new Float64Array(8); let w = 0, sq = 0;
    for (const k of list) {
      const o = rest[k]! * D, part = left[k]!, l = part * (g.data[o + 4]! + g.data[o + 5]!); w += l;
      for (let a = 0; a < 3; a++) { s[a]! += l * g.data[o + a]!; sq += l * g.data[o + a]! ** 2; }
      for (let a = 0; a < 4; a++) s[4 + a]! += part * g.data[o + 4 + a]!;
    }
    for (let a = 0; a < 3; a++) s[a]! /= w;
    s[3] = Math.sqrt(Math.max(0, sq / w - s[0]! ** 2 - s[1]! ** 2 - s[2]! ** 2));
    out.set(s, 8 * c++);
  }
  let near = Infinity;
  for (const i of own.length ? own : order) { const o = i * D; near = Math.min(near, Math.hypot(g.data[o]! - eye[0], g.data[o + 1]! - eye[1], g.data[o + 2]! - eye[2])); }
  return { near, singles: Uint32Array.from(own), shown: Float32Array.from(shown), groups: out };
}

/** Table rows and prims of a choice. Light in units of the gas rows' strongest lines, the star in 1e6 Lsun. */
export function pnPrims(g: PnGalaxy, choice: PnChoice, firstRow: number): { rows: Float32Array; prims: VtPrimSource[] } {
  const n = choice.singles.length, m = choice.groups.length / 8, rows = new Float32Array(4 * VT_PN_ROWS * (n + m)), prims: VtPrimSource[] = [];
  const put = (k: number, c: V3, light: ArrayLike<number>, at: number, rms: number, outer: number, reach: number, share = 1) => {
    rows.set([share * light[at]! / g.unit[0], share * light[at + 1]! / g.unit[1], share * light[at + 2]! / g.unit[2], share * light[at + 3]! * 1e-6, 0, 0, 0, 0, outer, rms, outer, 0], 4 * VT_PN_ROWS * k);
    const e = reach / g.pc;
    // Blurred over a pixel its light reaches 2.74 of them; a node is at least 16 across where it is read.
    prims.push({ kind: VtPrimKind.PN, centre: c, rows: fineCentre(c), params: [firstRow + VT_PN_ROWS * k, g.pc, e, 0], pad: 2.74 / 16, lo: c.map(x => x - e) as V3, hi: c.map(x => x + e) as V3 });
  };
  choice.singles.forEach((i, k) => {
    const o = i * PN_FLOATS, r = g.data[o + 3]!;
    put(k, [g.data[o]!, g.data[o + 1]!, g.data[o + 2]!], g.data, o + 4, RMS * r, OUTER * r, PN_REACH * r, choice.shown[k]!);
  });
  for (let k = 0; k < m; k++) {
    // A group is never a shell: with no outer radius it stays a Gaussian of its members' spread.
    const o = 8 * k, rms = choice.groups[o + 3]! * g.pc;
    put(n + k, [choice.groups[o]!, choice.groups[o + 1]!, choice.groups[o + 2]!], choice.groups, o + 4, rms, 0, 3.2 * rms);
  }
  return { rows, prims };
}

interface Slot { x: number; y: number; n: number; m: number; id: number; system: number; map: PnTexels | null; asked: number }

export class VtPn {
  private galaxies: (PnGalaxy | null)[] = [];
  private firstRow = 0;
  private eyes: V3[] = [];
  private pix = 0;
  private choice: (PnChoice | null)[] = [];
  private rowOf: Map<number, number>[] = [];
  private readonly slots: Slot[] = [];
  private worker: Worker | null = null;
  private job = 0;
  private waiting = new Map<number, Slot>();
  /** Goes up whenever a map lands. */
  built = 0;
  onMap?: () => void;

  constructor(private device: GPUDevice, private tiles: VtTiles) {
    for (const s of pnSlots()) this.slots.push({ ...s, id: -1, system: 0, map: null, asked: 0 });
  }
  get pending() { return this.waiting.size; }
  private heard: (() => void)[] = [];
  /** Resolves when the worker next answers. */
  arrived(): Promise<void> { return new Promise(r => { this.heard.push(r); }); }
  private tell() { this.onMap?.(); for (const f of this.heard.splice(0)) f(); }

  setScene(galaxies: (PnGalaxy | null)[], firstRow: number) {
    if (galaxies.some(Boolean)) this.tiles.room([PN_ATLAS[0], NEBULAE_AT + PN_ATLAS[1], PN_ATLAS[2]]);
    this.galaxies = galaxies; this.firstRow = firstRow; this.eyes = []; this.choice = galaxies.map(() => null); this.rowOf = galaxies.map(() => new Map()); this.waiting.clear();
    for (const s of this.slots) { s.id = -1; s.map = null; }
  }

  /**
   * New prims per system when the view has moved enough to change who is bright (a tenth of the way to the nearest
   * nebula drawn alone) or a pixel has become as much wider or narrower, else null. Eyes in each system's own units; pix: a pixel's width per unit distance.
   */
  choose(tables: GPUBuffer, eyes: V3[], pix: number): VtPrimSource[][] | null {
    const live = this.galaxies.filter(Boolean).length;
    if (!live) return null;
    const moved = Math.abs(pix / this.pix - 1) > 0.1 || eyes.some((e, i) => {
      const g = this.galaxies[i], was = this.eyes[i], c = this.choice[i];
      if (!g) return false;
      if (!was || !c) return true;
      return Math.hypot(e[0] - was[0], e[1] - was[1], e[2] - was[2]) > 0.1 * Math.max(c.near, 1 / g.pc);
    });
    if (!moved) return null;
    this.eyes = eyes.map(e => [...e] as V3); this.pix = pix;
    let row = this.firstRow;
    return this.galaxies.map((g, i) => {
      this.rowOf[i]!.clear();
      if (!g) return [];
      const c = this.choice[i] = choosePn(g, eyes[i]!, Math.floor(PN_SINGLES / live), Math.floor(PN_GROUPS / live), pix), { rows, prims } = pnPrims(g, c, row);
      this.device.queue.writeBuffer(tables, 16 * row, rows as Float32Array<ArrayBuffer>);
      c.singles.forEach((k, j) => this.rowOf[i]!.set(k, row + VT_PN_ROWS * j));
      for (const s of this.slots) if (s.id >= 0 && s.system === i && s.map) this.link(tables, s);
      row += rows.length / 4;
      return prims;
    });
  }

  private link(tables: GPUBuffer, s: Slot) {
    const row = this.rowOf[s.system]!.get(s.id), t = s.map!;
    if (row !== undefined) this.device.queue.writeBuffer(tables, 16 * (row + 1), Float32Array.of(s.x, s.y, t.n, t.m, t.rOutPc, t.rmsPc, this.galaxies[s.system]!.data[s.id * PN_FLOATS + 3]!));
  }
  private unlink(tables: GPUBuffer, s: Slot) {
    const row = s.id < 0 ? undefined : this.rowOf[s.system]?.get(s.id);
    // Another map of the same nebula, coarser or finer, may have taken over.
    const other = this.slots.find(q => q !== s && q.id === s.id && q.system === s.system && q.map);
    if (other) this.link(tables, other); else if (row !== undefined) { const r = this.galaxies[s.system]!.data[s.id * PN_FLOATS + 3]!; this.device.queue.writeBuffer(tables, 16 * (row + 1), Float32Array.of(0, 0, 0, 0, r, RMS * r, r)); }
    s.id = -1; s.map = null; this.waiting.delete(s.asked);
  }

  /** Give maps to the largest nebulae on the screen and ask the worker for the missing ones. */
  maps(tables: GPUBuffer, eyes: V3[], pix: number) {
    const seen: { id: number; system: number; px: number }[] = [];
    this.choice.forEach((c, system) => {
      const g = this.galaxies[system], e = eyes[system]!;
      if (g && c) for (const id of c.singles) {
        const o = id * PN_FLOATS, d = Math.hypot(g.data[o]! - e[0], g.data[o + 1]! - e[1], g.data[o + 2]! - e[2]), px = g.data[o + 3]! / g.pc / Math.max(pix * d, 1e-15);
        if (px > SIZES[1].px * 0.7) seen.push({ id, system, px });
      }
    });
    seen.sort((a, b) => b.px - a.px);
    this.globules(tables, eyes, pix, seen[0]);
    const room = new Map<number, number>(SIZES.map(s => [s.n, s.at.length])), want: { id: number; system: number; n: number }[] = [];
    for (const v of seen) for (const z of SIZES) {
      const held = this.slots.some(s => s.id === v.id && s.system === v.system && s.n === z.n);
      if (v.px < z.px * (held ? 0.7 : 1) || !room.get(z.n)) continue;
      room.set(z.n, room.get(z.n)! - 1); want.push({ id: v.id, system: v.system, n: z.n }); break;
    }
    const is = (s: Slot, w: (typeof want)[number]) => s.id === w.id && s.system === w.system && s.n === w.n;
    // A map stays until the one of another size that follows it has come: no plain disc between the two.
    const next = (s: Slot) => want.find(w => w.id === s.id && w.system === s.system && !this.slots.some(q => is(q, w) && q.map));
    for (const s of this.slots) if (s.id >= 0 && !want.some(w => is(s, w)) && !(s.map && next(s))) this.unlink(tables, s);
    for (const w of want) if (!this.slots.some(s => is(s, w))) {
      const s = this.slots.find(x => x.n === w.n && x.id < 0) ?? this.slots.find(x => x.n === w.n && !want.some(v => is(x, v)));
      if (!s) continue;
      if (s.id >= 0) this.unlink(tables, s);
      s.id = w.id; s.system = w.system; s.asked = ++this.job; this.waiting.set(s.asked, s);
      this.thread(tables).postMessage({ job: s.asked, id: this.galaxies[w.system]!.ids[w.id]!, n: s.n, m: s.m });
    }
  }

  /** Row whose nebula shows its globules now. */
  private withGlobules = 0;
  private globules(tables: GPUBuffer, eyes: V3[], pix: number, top: { id: number; system: number; px: number } | undefined) {
    const Q = this.device.queue, first = this.firstRow + VT_PN_ROWS * PN_MAX;
    let row = 0;
    if (top && top.px > GLOBULES_FROM) {
      const g = this.galaxies[top.system]!, o = top.id * PN_FLOATS, r = g.data[o + 3]! / g.pc;
      const rows = globuleRows(g.ids[top.id]!, eyes[top.system]!.map((x, a) => (x - g.data[o + a]!) / r) as V3, pix);
      if (rows) { row = this.rowOf[top.system]!.get(top.id) ?? 0; Q.writeBuffer(tables, 16 * first, rows as Float32Array<ArrayBuffer>); }
    }
    if (this.withGlobules && this.withGlobules !== row) Q.writeBuffer(tables, 16 * (this.withGlobules + 2) + 12, new Float32Array(1));
    // Written every time: choose() lays the rows out anew.
    if (row) Q.writeBuffer(tables, 16 * (row + 2) + 12, Float32Array.of(first));
    this.withGlobules = row;
  }

  private thread(tables: GPUBuffer) {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('./pn-worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<PnTexels & { job: number }>) => {
      const t = e.data, s = this.waiting.get(t.job);
      if (!s) { this.tell(); return; }
      this.waiting.delete(t.job);
      this.device.queue.writeTexture({ texture: this.tiles.texture, origin: [s.x, NEBULAE_AT + s.y, 0] }, t.texels, { bytesPerRow: 8 * (t.n + 2), rowsPerImage: t.n + 2 }, [t.n + 2, t.n + 2, t.m]);
      const c = PN_COARSE, w = c.n + 2, [cx, cy, cz] = coarseAt(this.slots.indexOf(s));
      this.device.queue.writeTexture({ texture: this.tiles.texture, origin: [cx, NEBULAE_AT + cy, cz] }, t.coarse, { bytesPerRow: 8 * w, rowsPerImage: w }, [w, w, c.m]);
      s.map = t; this.link(tables, s); this.built++; this.tell();
    };
    this.worker.onerror = e => { console.error('planetary nebula worker failed', e.message); for (const s of this.waiting.values()) s.map = null; this.waiting.clear(); this.tell(); };
    return this.worker;
  }
  destroy() { this.worker?.terminate(); }
}
