/**
 * Planetary nebulae in the live march: which of a galaxy's ~24,000 are prims
 * of their own from here, how the rest keep their light, and the maps of
 * those near enough to show a shape (built in a worker).
 */
import { nebulaUnit } from '../spectra';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { planetaryNebulae, PN_FLOATS } from '../physics/planetary/population';
import { VT_PN_ROWS, VtPrimKind } from './layout';
import type { PnTexels } from './pn-map';
import type { VtPrimSource } from './prims';

type V3 = [number, number, number];
export const PN_ATLAS = { width: 2048, height: 1960 };
/** Nebulae drawn one by one, over all the scene's galaxies, and the groups that carry the rest. */
export const PN_SINGLES = 1024, PN_GROUPS = 512;
const PN_MAX = PN_SINGLES + PN_GROUPS;
export const PN_TABLE_ROWS = VT_PN_ROWS * PN_MAX;
/** Rms and outer radius over the catalogue radius until the map says better [M on 40 draws: rms 0.35-1.58, median 0.85]. */
const RMS = 0.85, OUTER = 1;
/** A map cannot reach past this many catalogue radii (ansae and all) [M on 400 draws: 1.1-6.3]. */
export const PN_REACH = 7;
/** Atlas room: how many maps of each size, and the radius in pixels that wants one. */
const SIZES = [{ n: 160, m: 60, count: 1, px: 60 }, { n: 96, m: 40, count: 5, px: 5 }] as const;
/** Where each map sits in the atlas layer. */
export function pnSlots(across: number) {
  const out: { x: number; y: number; n: number; m: number }[] = [];
  let y = 0;
  for (const { n, m, count } of SIZES) for (let i = 0, h = Math.ceil(m / Math.floor(across / (n + 2))) * (n + 2); i < count; i++, y += h) out.push({ x: 0, y, n, m });
  return { slots: out, rows: y };
}

export interface PnGalaxy { count: number; data: Float32Array; ids: Uint32Array; pc: number; unit: [number, number, number] }
export function pnGalaxy(ctx: GalaxyStructureContext): PnGalaxy | null {
  if (!ctx.gas || ctx.params.scaffoldOnly || ctx.params.enableHiiNebulae === false) return null;
  const p = planetaryNebulae(ctx);
  return p.count ? { ...p, pc: 1000 * ctx.gas.kpcPerUnit, unit: nebulaUnit() } : null;
}

export interface PnChoice {
  /** Nebulae with a prim of their own, brightest on the sky first. */
  singles: Uint32Array;
  /** Sums over the rest by place: x, y, z, rms size (scene units), then the four lights in erg/s and Lsun. */
  groups: Float32Array;
}
/** The nebulae brightest from `eye` one by one, the rest summed in cells of a 32 x 32 x 5 grid. No light is dropped. */
export function choosePn(g: PnGalaxy, eye: V3, singles: number, groups: number): PnChoice {
  const D = PN_FLOATS, flux = new Float64Array(g.count);
  for (let i = 0; i < g.count; i++) {
    const o = i * D, d2 = (g.data[o]! - eye[0]) ** 2 + (g.data[o + 1]! - eye[1]) ** 2 + (g.data[o + 2]! - eye[2]) ** 2;
    flux[i] = (g.data[o + 4]! + g.data[o + 5]!) / (d2 + 1e-12);
  }
  const order = Uint32Array.from({ length: g.count }, (_, i) => i);
  const kept = Math.min(singles, g.count);
  if (kept < g.count) order.sort((a, b) => flux[b]! - flux[a]!);
  let half = 1e-6, high = 1e-6;
  for (let k = kept; k < g.count; k++) { const o = order[k]! * D; half = Math.max(half, Math.abs(g.data[o]!), Math.abs(g.data[o + 1]!)); high = Math.max(high, Math.abs(g.data[o + 2]!)); }
  const cells = new Map<number, number[]>();
  // Cells halve in number until they fit.
  for (let n = 32; ; n = n >> 1) {
    cells.clear();
    for (let k = kept; k < g.count; k++) {
      const i = order[k]!, o = i * D, at = (a: number, h: number, m: number) => Math.min(m - 1, Math.floor((g.data[o + a]! / h + 1) / 2 * m));
      const key = (at(2, high, n > 4 ? 5 : 1) * n + at(1, half, n)) * n + at(0, half, n), c = cells.get(key);
      if (c) c.push(i); else cells.set(key, [i]);
    }
    if (cells.size <= groups || n === 1) break;
  }
  const out = new Float32Array(8 * cells.size);
  let c = 0;
  for (const list of cells.values()) {
    const s = new Float64Array(8); let w = 0, sq = 0;
    for (const i of list) {
      const o = i * D, l = g.data[o + 4]! + g.data[o + 5]!; w += l;
      for (let a = 0; a < 3; a++) { s[a]! += l * g.data[o + a]!; sq += l * g.data[o + a]! ** 2; }
      for (let a = 0; a < 4; a++) s[4 + a]! += g.data[o + 4 + a]!;
    }
    for (let a = 0; a < 3; a++) s[a]! /= w;
    s[3] = Math.sqrt(Math.max(0, sq / w - s[0]! ** 2 - s[1]! ** 2 - s[2]! ** 2));
    out.set(s, 8 * c++);
  }
  return { singles: order.slice(0, kept), groups: out };
}

/** Table rows and prims of a choice. Light in units of the gas rows' strongest lines, the star in 1e6 Lsun. */
export function pnPrims(g: PnGalaxy, choice: PnChoice, firstRow: number): { rows: Float32Array; prims: VtPrimSource[] } {
  const n = choice.singles.length, m = choice.groups.length / 8, rows = new Float32Array(4 * VT_PN_ROWS * (n + m)), prims: VtPrimSource[] = [];
  const put = (k: number, c: V3, light: ArrayLike<number>, at: number, rms: number, outer: number, reach: number) => {
    rows.set([light[at]! / g.unit[0], light[at + 1]! / g.unit[1], light[at + 2]! / g.unit[2], light[at + 3]! * 1e-6, 0, -1, 0, 0, outer, rms, outer, 1], 4 * VT_PN_ROWS * k);
    const e = reach / g.pc;
    // Blurred over a pixel its light reaches 2.74 of them; a node is at least 16 across where it is read.
    prims.push({ kind: VtPrimKind.PN, centre: c, params: [firstRow + VT_PN_ROWS * k, g.pc, e, 0], pad: 2.74 / 16, lo: c.map(x => x - e) as V3, hi: c.map(x => x + e) as V3 });
  };
  choice.singles.forEach((i, k) => {
    const o = i * PN_FLOATS, r = g.data[o + 3]!;
    put(k, [g.data[o]!, g.data[o + 1]!, g.data[o + 2]!], g.data, o + 4, RMS * r, OUTER * r, PN_REACH * r);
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
  private choice: (PnChoice | null)[] = [];
  private rowOf: Map<number, number>[] = [];
  private readonly slots: Slot[] = [];
  private worker: Worker | null = null;
  private job = 0;
  private waiting = new Map<number, Slot>();
  /** Goes up whenever a map lands. */
  built = 0;
  onMap?: () => void;

  readonly atlas: GPUTexture;

  constructor(private device: GPUDevice) {
    this.atlas = device.createTexture({ label: 'planetary nebula maps', size: [PN_ATLAS.width, PN_ATLAS.height], format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const { slots, rows } = pnSlots(PN_ATLAS.width);
    if (rows > PN_ATLAS.height) throw new RangeError(`planetary nebula atlas needs ${rows} rows`);
    for (const s of slots) this.slots.push({ ...s, id: -1, system: 0, map: null, asked: 0 });
  }
  get pending() { return this.waiting.size; }

  setScene(galaxies: (PnGalaxy | null)[], firstRow: number) {
    this.galaxies = galaxies; this.firstRow = firstRow; this.eyes = []; this.choice = galaxies.map(() => null); this.rowOf = galaxies.map(() => new Map()); this.waiting.clear();
    for (const s of this.slots) { s.id = -1; s.map = null; }
  }

  /**
   * New prims per system when the view has moved enough to change who is bright (a tenth of the way to the nearest
   * nebula drawn alone), else null. Eyes in each system's own units.
   */
  choose(tables: GPUBuffer, eyes: V3[]): VtPrimSource[][] | null {
    const live = this.galaxies.filter(Boolean).length;
    if (!live) return null;
    const moved = eyes.some((e, i) => {
      const g = this.galaxies[i], was = this.eyes[i], c = this.choice[i];
      if (!g) return false;
      if (!was || !c) return true;
      let near = Infinity;
      for (const k of c.singles) { const o = k * PN_FLOATS; near = Math.min(near, Math.hypot(g.data[o]! - was[0], g.data[o + 1]! - was[1], g.data[o + 2]! - was[2])); }
      return Math.hypot(e[0] - was[0], e[1] - was[1], e[2] - was[2]) > 0.1 * Math.max(near, 1 / g.pc);
    });
    if (!moved) return null;
    this.eyes = eyes.map(e => [...e] as V3);
    let row = this.firstRow;
    return this.galaxies.map((g, i) => {
      this.rowOf[i]!.clear();
      if (!g) return [];
      const c = this.choice[i] = choosePn(g, eyes[i]!, Math.floor(PN_SINGLES / live), Math.floor(PN_GROUPS / live)), { rows, prims } = pnPrims(g, c, row);
      this.device.queue.writeBuffer(tables, 16 * row, rows as Float32Array<ArrayBuffer>);
      c.singles.forEach((k, j) => this.rowOf[i]!.set(k, row + VT_PN_ROWS * j));
      for (const s of this.slots) if (s.id >= 0 && s.system === i && s.map) this.link(tables, s);
      row += rows.length / 4;
      return prims;
    });
  }

  private link(tables: GPUBuffer, s: Slot) {
    const row = this.rowOf[s.system]!.get(s.id), t = s.map!;
    if (row !== undefined) this.device.queue.writeBuffer(tables, 16 * (row + 1), Float32Array.of(s.x, s.y, t.n, t.m, t.rOutPc, t.rmsPc, this.galaxies[s.system]!.data[s.id * PN_FLOATS + 3]!, t.cols));
  }
  private unlink(tables: GPUBuffer, s: Slot) {
    const row = s.id < 0 ? undefined : this.rowOf[s.system]?.get(s.id);
    if (row !== undefined) { const r = this.galaxies[s.system]!.data[s.id * PN_FLOATS + 3]!; this.device.queue.writeBuffer(tables, 16 * (row + 1), Float32Array.of(0, -1, 0, 0, r, RMS * r, r, 1)); }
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
    const room = new Map<number, number>(SIZES.map(s => [s.n, s.count])), want: { id: number; system: number; n: number }[] = [];
    for (const v of seen) for (const z of SIZES) {
      const held = this.slots.some(s => s.id === v.id && s.system === v.system && s.n === z.n);
      if (v.px < z.px * (held ? 0.7 : 1) || !room.get(z.n)) continue;
      room.set(z.n, room.get(z.n)! - 1); want.push({ id: v.id, system: v.system, n: z.n }); break;
    }
    const is = (s: Slot, w: (typeof want)[number]) => s.id === w.id && s.system === w.system && s.n === w.n;
    for (const s of this.slots) if (s.id >= 0 && !want.some(w => is(s, w))) this.unlink(tables, s);
    for (const w of want) if (!this.slots.some(s => is(s, w))) {
      const s = this.slots.find(x => x.n === w.n && x.id < 0)!;
      s.id = w.id; s.system = w.system; s.asked = ++this.job; this.waiting.set(s.asked, s);
      this.thread(tables).postMessage({ job: s.asked, id: this.galaxies[w.system]!.ids[w.id]!, n: s.n, m: s.m });
    }
  }

  private thread(tables: GPUBuffer) {
    if (this.worker) return this.worker;
    this.worker = new Worker(new URL('./pn-worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<PnTexels & { job: number }>) => {
      const t = e.data, s = this.waiting.get(t.job);
      if (!s) return;
      this.waiting.delete(t.job);
      this.device.queue.writeTexture({ texture: this.atlas, origin: [s.x, s.y] }, t.texels, { bytesPerRow: 8 * t.width, rowsPerImage: t.height }, [t.width, t.height, 1]);
      s.map = t; this.link(tables, s); this.built++; this.onMap?.();
    };
    this.worker.onerror = e => { console.error('planetary nebula worker failed', e.message); for (const s of this.waiting.values()) s.map = null; this.waiting.clear(); this.onMap?.(); };
    return this.worker;
  }
  destroy() { this.worker?.terminate(); this.atlas.destroy(); }
}
