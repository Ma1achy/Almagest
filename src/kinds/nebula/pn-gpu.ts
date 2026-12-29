import { largest, mapSizes } from '../../engine/visible';
/**
 * Planetary nebulae in the live march: which of a galaxy's ~24,000 are prims
 * of their own from here, the smooth light they all add to the old stars', and
 * the maps of those near enough to show a shape (built in a worker).
 */
import { spawn } from '../../core/spawn';
import { nebulaUnit } from '../../makers/galaxy/spectra';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { planetaryNebulae, PN_FLOATS } from '../../makers/galaxy/physics/planetary/population';
import { drawNebula, globules, GLOBULES_MAX } from '../../makers/galaxy/physics/planetary/shape';
import { Table } from '../../engine/table';
import { PnRows, VT_PN_ROWS, VtPrimKind } from '../../engine/volume/layout';
import { PN_COARSE, type PnTexels } from './pn-map';
import { fineCentre, type VtPrimSource } from '../../engine/volume/prims';
import { PN_SMOOTH_ROWS } from '../../engine/volume/scene';
import { NEBULAE_AT, type VtTiles } from '../../engine/volume/tiles';

type V3 = [number, number, number];
/** Nebulae drawn one by one, over all the scene's galaxies. */
export const PN_SINGLES = 1024;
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
/** One globule: place (outer radii), radius of its head; axis its tail lies along, its length; light and form. */
export const KnotRows = new Table('PN_KNOT', { place: ['x', 'y', 'z', 'size'], tail: ['x', 'y', 'z', 'long'], look: ['light', 'stretch', 'bend', 'seed'] } as const);
/** All of them: the two axes of the grid on the sky with the share of light they give and the grid's half width, its cells, the list, the globules. */
export const GlobuleRows = new Table('PN_GLOBS', { first: ['x', 'y', 'z', 'share'], second: ['x', 'y', 'z', 'half'], cells: CELLS * CELLS / 4, list: LISTED / 4, knots: KnotRows.rows * GLOBULES_MAX } as const);
export const PN_GLOBULE_ROWS = GlobuleRows.rows;
/** Rows all nebulae need: their own, then the globules. */
export const PN_TABLE_ROWS = VT_PN_ROWS * PN_SINGLES + PN_GLOBULE_ROWS;
/** Radius in pixels of the smallest nebula whose globules are drawn one by one. */
const GLOBULES_FROM = 90;
/**
 * The globules of nebula `id` as the march reads them, for an eye at `eye` (from the nebula's centre, in its outer radii) and
 * a pixel of `pix` per unit distance. Those too small to be resolved stay in the nebula's own light, and join it gradually.
 */
const xyz = (v: readonly number[]) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
let held: { id: number } & ReturnType<typeof globules> = { id: -1, list: [], share: 0 };
export function globuleRows(id: number, eye: V3, pix: number): Float32Array | null {
  if (held.id !== id) held = { id, ...globules(drawNebula(id)) };
  const { list, share } = held, out = new Float32Array(4 * PN_GLOBULE_ROWS);
  if (!list.length) return null;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map(x => x / l) as V3; };
  const f = unit(eye.map(x => -x)), a = unit(Math.abs(f[2]) < 0.9 ? [f[1], -f[0], 0] : [0, f[2], -f[1]]), b: V3 = [f[1] * a[2] - f[2] * a[1], f[2] * a[0] - f[0] * a[2], f[0] * a[1] - f[1] * a[0]];
  const half = 1.6, cells: number[][] = Array.from({ length: CELLS * CELLS }, () => []);
  let drawn = 0;
  list.forEach((g, k) => {
    const to = g.at.map((x, i) => x - eye[i]!), dist = Math.hypot(...to), px = pix * dist, seen = Math.min(1, Math.max(0, (g.size / px - 0.7) / 0.8));
    if (!seen) return;
    drawn += seen * g.light;
    KnotRows.writeSome({ place: { ...xyz(g.at), size: g.size }, tail: { ...xyz(g.tail), long: g.long }, look: { light: share * seen * g.light, stretch: g.stretch, bend: g.bend, seed: g.seed } },
      out, GlobuleRows.at.knots + KnotRows.rows * k);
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
  GlobuleRows.writeSome({ first: { ...xyz(a), share: share * drawn }, second: { ...xyz(b), half } }, out);
  const cell0 = GlobuleRows.float('cells'), list0 = GlobuleRows.float('list');
  let at = 0;
  cells.forEach((c, i) => {
    const n = Math.min(c.length, LISTED - at);
    out[cell0 + i] = 16 * at + n;
    for (let k = 0; k < n; k++) out[list0 + at++] = c[k]!;
  });
  return out;
}

export interface PnGalaxy { count: number; data: Float32Array; ids: Uint32Array; bulge: Uint8Array; pc: number; unit: [number, number, number] }
/**
 * The light of all nebulae of a galaxy as part of its old stars', whose places they share: in the units of l_nebula's four rows, for each of PN_SMOOTH_ROWS.
 * What those drawn one by one show themselves is taken off again (pnLeft).
 */
export function pnSmooth(g: PnGalaxy): Float64Array {
  const out = new Float64Array(4 * PN_SMOOTH_ROWS), unit = [1 / g.unit[0], 1 / g.unit[1], 1 / g.unit[2], 1e-6];
  for (let i = 0; i < g.count; i++) {
    // The accepted look parts its disc's spectrum by radius (stellar-spectra.wgsl spectra).
    const o = i * PN_FLOATS, t = Math.min(1, Math.max(0, (Math.hypot(g.data[o]!, g.data[o + 1]!) - .33) / .4)), inner = 1 - t * t * (3 - 2 * t);
    for (let a = 0; a < 4; a++) { const l = g.data[o + 4 + a]! * unit[a]!; if (g.bulge[i]) out[a]! += l; else { out[4 + a]! += (1 - inner) * l; out[8 + a]! += inner * l; } }
  }
  return out;
}
export function pnGalaxy(ctx: GalaxyStructureContext): PnGalaxy | null {
  if (!ctx.gas || ctx.params.scaffoldOnly || ctx.params.smallNebulae === false) return null;
  const p = planetaryNebulae(ctx);
  return p.count ? { ...p, pc: 1000 * ctx.gas.kpcPerUnit, unit: nebulaUnit() } : null;
}

/**
 * Of each of the four lights, the share left to the old stars when some nebulae show their own. In steps of a fiftieth: the spectra are made anew when it
 * changes, and no more than a hundredth of the nebulae's light is counted twice or lost.
 */
export function pnLeft(g: PnGalaxy, c: Pick<PnChoice, 'singles' | 'shown'>): number[] {
  return [4, 5, 6, 7].map(a => {
    let all = 0, own = 0;
    for (let i = 0; i < g.count; i++) all += g.data[i * PN_FLOATS + a]!;
    c.singles.forEach((i, k) => { own += c.shown[k]! * g.data[i * PN_FLOATS + a]!; });
    return 1 - Math.round(50 * own / Math.max(all, 1e-300)) / 50;
  });
}

export interface PnChoice {
  /** Nebulae with a prim of their own, brightest on the sky first. */
  singles: Uint32Array;
  /** Share of its light that each of them shows itself. */
  shown: Float32Array;
  /** Distance from the eye to the nearest single, or to the nearest nebula where there is none. */
  near: number;
}
/** Diameter in pixels below which a nebula is only smooth light, and from which on it is all there. Unresolved ones near the eye stay: they are dots. */
const PN_OWN = [0.1, 0.3] as const;
/** The nebulae brightest from `eye`, but for those far smaller than a pixel (`pix`: its width per unit distance; 0: none is). */
export function choosePn(g: PnGalaxy, eye: V3, singles: number, pix = 0): PnChoice {
  const D = PN_FLOATS, flux = new Float64Array(g.count), far = new Float64Array(g.count), mine: number[] = [];
  let near = Infinity;
  for (let i = 0; i < g.count; i++) {
    const o = i * D, d = far[i] = Math.hypot(g.data[o]! - eye[0], g.data[o + 1]! - eye[1], g.data[o + 2]! - eye[2]);
    flux[i] = (g.data[o + 4]! + g.data[o + 5]!) / (d * d + 1e-12); near = Math.min(near, d);
    if (2 * g.data[o + 3]! / g.pc > PN_OWN[0] * pix * d) mine.push(i);
  }
  if (mine.length > singles) { mine.sort((a, b) => flux[b]! - flux[a]!); mine.length = singles; }
  const shown = mine.map(i => { const t = pix > 0 ? Math.min(1, (2 * g.data[i * D + 3]! / g.pc / (pix * far[i]!) - PN_OWN[0]) / (PN_OWN[1] - PN_OWN[0])) : 1; return t * t * (3 - 2 * t); });
  return { near: mine.length ? mine.reduce((m, i) => Math.min(m, far[i]!), Infinity) : near, singles: Uint32Array.from(mine), shown: Float32Array.from(shown) };
}

const NO_MAP = { x: 0, y: 0, n: 0, m: 0 } as const;
/** Table rows and prims of a choice. Light in units of the gas rows' strongest lines, the star in 1e6 Lsun. */
export function pnPrims(g: PnGalaxy, choice: Pick<PnChoice, 'singles' | 'shown'>, firstRow: number): { rows: Float32Array; prims: VtPrimSource[] } {
  const rows = new Float32Array(4 * VT_PN_ROWS * choice.singles.length), prims: VtPrimSource[] = [];
  choice.singles.forEach((i, k) => {
    const o = i * PN_FLOATS, r = g.data[o + 3]!, c: V3 = [g.data[o]!, g.data[o + 1]!, g.data[o + 2]!], share = choice.shown[k]!, e = PN_REACH * r / g.pc;
    PnRows.writeSome({ light: { high: share * g.data[o + 4]! / g.unit[0], hydrogen: share * g.data[o + 5]! / g.unit[1], low: share * g.data[o + 6]! / g.unit[2], star: share * g.data[o + 7]! * 1e-6 }, map: NO_MAP,
      size: { grid: OUTER * r, rms: RMS * r, outer: OUTER * r, globules: 0 } }, rows, VT_PN_ROWS * k);
    // Blurred over a pixel its light reaches 2.74 of them; a node is at least 16 across where it is read.
    prims.push({ kind: VtPrimKind.PN, centre: c, rows: fineCentre(c), params: [firstRow + VT_PN_ROWS * k, g.pc, e, 0], pad: 2.74 / 16, lo: c.map(x => x - e) as V3, hi: c.map(x => x + e) as V3 });
  });
  return { rows, prims };
}

interface Slot { x: number; y: number; n: number; m: number; id: number; system: number; map: PnTexels | null; asked: number }

export class VtPn {
  private galaxies: (PnGalaxy | null)[] = [];
  private firstRow = 0;
  private eyes: V3[] = [];
  private pix = 0;
  /** pnLeft of each galaxy, for the nebulae chosen last. */
  left: (number[] | null)[] = [];
  private choice: (PnChoice | null)[] = [];
  private rowOf: Map<number, number>[] = [];
  private readonly slots: Slot[] = [];
  private worker: Worker | null = null;
  private job = 0;
  private request = '';
  private refused = '';
  private selected = new Map<string, number>();
  omitted = 0;
  private waiting = new Map<number, Slot>();
  /** Goes up whenever a map lands. */
  built = 0;
  onMap?: () => void;

  constructor(private device: GPUDevice, private tiles: VtTiles) {
    for (const s of pnSlots()) this.slots.push({ ...s, id: -1, system: 0, map: null, asked: 0 });
  }
  get count() { return this.rowOf.reduce((n, rows) => n + rows.size, 0); }
  get pending() { return this.waiting.size; }
  private heard: (() => void)[] = [];
  /** Resolves when the worker next answers. */
  arrived(): Promise<void> { return new Promise(r => { this.heard.push(r); }); }
  private tell() { this.onMap?.(); for (const f of this.heard.splice(0)) f(); }

  /** `stays`: for each galaxy, its number in the scene before, where it is the same one: its nebulae keep their maps, also those still being made. Their rows are written with the next eye. */
  setScene(galaxies: (PnGalaxy | null)[], firstRow: number, stays: readonly (number | undefined)[] = []) {
    this.refused = ''; this.selected.clear(); this.omitted = 0;
    this.galaxies = galaxies; this.firstRow = firstRow; this.eyes = []; this.choice = galaxies.map(() => null); this.rowOf = galaxies.map(() => new Map()); this.withGlobules = 0;
    for (const s of this.slots) {
      const now = s.id < 0 ? -1 : stays.indexOf(s.system);
      if (now >= 0 && galaxies[now]) s.system = now; else { this.waiting.delete(s.asked); s.id = -1; s.map = null; }
    }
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
    this.left = [];
    return this.galaxies.map((g, i) => {
      this.rowOf[i]!.clear();
      this.left[i] = null;
      if (!g) return [];
      const c = this.choice[i] = choosePn(g, eyes[i]!, Math.floor(PN_SINGLES / live), pix), { rows, prims } = pnPrims(g, c, row);
      this.left[i] = pnLeft(g, c);
      this.device.queue.writeBuffer(tables, 16 * row, rows as Float32Array<ArrayBuffer>);
      c.singles.forEach((k, j) => this.rowOf[i]!.set(k, row + VT_PN_ROWS * j));
      for (const s of this.slots) if (s.id >= 0 && s.system === i && s.map) this.link(tables, s);
      row += rows.length / 4;
      return prims;
    });
  }

  /** Its map and sizes, without the globules, which are another's to write. */
  private place(tables: GPUBuffer, row: number, map: { x: number; y: number; n: number; m: number }, size: { grid: number; rms: number; outer: number }) {
    this.device.queue.writeBuffer(tables, PnRows.byte(row, 'map'), PnRows.patch({ map }).data);
    const p = PnRows.part(row, 'size', size); this.device.queue.writeBuffer(tables, p.byte, p.data);
  }
  private link(tables: GPUBuffer, s: Slot) {
    const row = this.rowOf[s.system]!.get(s.id), t = s.map!;
    if (row !== undefined) this.place(tables, row, { x: s.x, y: s.y, n: t.n, m: t.m }, { grid: t.rOutPc, rms: t.rmsPc, outer: this.galaxies[s.system]!.data[s.id * PN_FLOATS + 3]! });
  }
  private unlink(tables: GPUBuffer, s: Slot) {
    const row = s.id < 0 ? undefined : this.rowOf[s.system]?.get(s.id);
    // Another map of the same nebula, coarser or finer, may have taken over.
    const other = this.slots.find(q => q !== s && q.id === s.id && q.system === s.system && q.map);
    if (other) this.link(tables, other); else if (row !== undefined) { const r = this.galaxies[s.system]!.data[s.id * PN_FLOATS + 3]!; this.place(tables, row, NO_MAP, { grid: r, rms: RMS * r, outer: r }); }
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
    const id = (v: { system: number; id: number }) => v.system + '/' + v.id;
    const held = new Set(this.selected.keys());
    for (const s of this.slots) if (s.id >= 0) held.add(id(s));
    const ordered = largest(seen.map(v => ({ ...v, key: id(v), radiusPx: v.px })), seen.length, held);
    this.globules(tables, eyes, pix, ordered[0]);
    const chosen = mapSizes(SIZES.map(s => ({ ...s, count: s.at.length })), ordered, v => ({
      key: v.key, radiusPx: v.px, held: this.selected.get(v.key) ?? this.slots.find(s => id(s) === v.key)?.n ?? 0,
    }));
    const want = [...chosen.want].map(([v, n]) => ({ id: v.id, system: v.system, n }));
    this.omitted = chosen.omitted;
    this.request = want.map(w => id(w) + '/' + w.n).sort().join(',');
    this.selected = new Map(want.map(w => [id(w), w.n]));
    if (this.refused !== this.request) this.refused = '';
    const is = (s: Slot, w: (typeof want)[number]) => s.id === w.id && s.system === w.system && s.n === w.n;
    // A map stays until the one of another size that follows it has come: no plain disc between the two.
    const next = (s: Slot) => want.find(w => w.id === s.id && w.system === s.system && !this.slots.some(q => is(q, w) && q.map));
    for (const s of this.slots) if (s.id >= 0 && !want.some(w => is(s, w)) && !(s.map && next(s))) this.unlink(tables, s);
    if (this.refused) return;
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
    const Q = this.device.queue, first = this.firstRow + VT_PN_ROWS * PN_SINGLES;
    let row = 0;
    if (top && top.px > GLOBULES_FROM) {
      const g = this.galaxies[top.system]!, o = top.id * PN_FLOATS, r = g.data[o + 3]! / g.pc;
      const rows = globuleRows(g.ids[top.id]!, eyes[top.system]!.map((x, a) => (x - g.data[o + a]!) / r) as V3, pix);
      if (rows) { row = this.rowOf[top.system]!.get(top.id) ?? 0; Q.writeBuffer(tables, 16 * first, rows as Float32Array<ArrayBuffer>); }
    }
    if (this.withGlobules && this.withGlobules !== row) Q.writeBuffer(tables, PnRows.byte(this.withGlobules, 'size', 'globules'), new Float32Array(1));
    // Written every time: choose() lays the rows out anew.
    if (row) Q.writeBuffer(tables, PnRows.byte(row, 'size', 'globules'), Float32Array.of(first));
    this.withGlobules = row;
  }

  private thread(tables: GPUBuffer) {
    if (this.worker) return this.worker;
    this.worker = spawn('planetary nebulae', () => new Worker(new URL('./pn-worker.ts', import.meta.url), { type: 'module' }), () => {
      this.worker?.terminate?.(); this.worker = null; this.refused = this.request;
      for (const s of this.waiting.values()) { s.id = -1; s.map = null; }
      this.waiting.clear(); this.tell();
    });
    this.worker.onmessage = (e: MessageEvent<PnTexels & { job: number }>) => {
      const t = e.data, s = this.waiting.get(t.job);
      if (!s) { this.tell(); return; }
      this.waiting.delete(t.job);
      // Room for them with the first that is large enough to have a map: from most places none is.
      this.tiles.room([PN_ATLAS[0], NEBULAE_AT + PN_ATLAS[1], PN_ATLAS[2]]);
      this.device.queue.writeTexture({ texture: this.tiles.texture, origin: [s.x, NEBULAE_AT + s.y, 0] }, t.texels, { bytesPerRow: 8 * (t.n + 2), rowsPerImage: t.n + 2 }, [t.n + 2, t.n + 2, t.m]);
      const c = PN_COARSE, w = c.n + 2, [cx, cy, cz] = coarseAt(this.slots.indexOf(s));
      this.device.queue.writeTexture({ texture: this.tiles.texture, origin: [cx, NEBULAE_AT + cy, cz] }, t.coarse, { bytesPerRow: 8 * w, rowsPerImage: w }, [w, w, c.m]);
      s.map = t; this.link(tables, s); this.built++; this.tell();
    };
    return this.worker;
  }
  destroy() { this.worker?.terminate(); }
}
