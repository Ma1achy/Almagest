/**
 * Grown clouds in the engine's one tree. Heaps near the eye and the towers of storms round them stand in it as guests with a root grid each (volume/tree.ts VtGuest): level 4 has the finest cells, those of the
 * whole block of core/src/grow.rs, and each level above has cells twice as wide. A node's `dust` word holds the slot of its brick in the pool of clouds (volume/pool.ts). Which bricks are wanted follows from the
 * eye alone. What is wanted and not there yet is read from the coarser brick over it, which always is; so there is never a hole.
 * The march has no buffer left for the nodes: it reads a table of them, one texel for each brick of the finest size (march/towers.wgsl `t_where`). Bricks and table change between two pictures, never within one.
 */
import { VT_NO_SLOT, VT_SLOT_MASK, VtNodeWord, packSlotWord } from '../photometric/volume/layout';
import type { VtCloudPool } from '../photometric/volume/pool';
import type { VtGuest, VtTree } from '../photometric/volume/tree';
import type { GrowAt, StockAt } from './core';
import { frameAt, type V3 } from './march/sky';
import { CELL_PX, TOWER_BYTES, TOWERS, towerWords, WHERE, type GrownAt } from './towers';

/** Level of the finest cells, and with it how many sizes there are. */
export const FINEST = 4;
/** Cells of the finest that a root's cell is wide. */
const ROOT = 1 << FINEST;
/** Bricks are asked for before they count, by this much of the way. */
const AHEAD = 1.2;
/** Bricks poured for one question: some 30 ms of the worker's time. */
export const POUR = 48;
/** So many questions in a row without an answer, and no more are asked: what is there stays. */
const FAILS = 5;
export type Pour = readonly [size: number, x: number, y: number, z: number];
export interface Poured { most: Float32Array; words: Uint32Array<ArrayBuffer> }
/** The eye over a block, km east, north and up of its middle; `pix`: what a pixel covers at 1 km. */
export interface BrickEye { at: V3; altKm: number; pix: number }
interface Kept { most: number; slot: number | null; words: Uint32Array<ArrayBuffer> | null; wanted: number }
const TEXELS = 18 ** 3;
/** Beyond this way from its eye a brick with cells `size` of the finest wide gives way to the next coarser one, km. */
export const reachOf = (cellKm: number, size: number, pix: number) => 2 * size * cellKm / (CELL_PX * Math.max(pix, 1e-9));

export class Bricks {
  private guest: VtGuest | null = null; private in: VtTree | null = null;
  private readonly kept = new Map<string, Kept>(); private readonly asked = new Set<string>(); private readonly dims: V3; private readonly lo: V3; private turn = 0;
  /** Wanted ones that are not there. */
  missing = 0; /** For which there was no slot. */ refused = 0;
  constructor(readonly stock: StockAt, readonly at: GrowAt, private readonly radiusKm: number) {
    const n = [0, 1, 2].map(k => [Math.floor(stock.lo[k]! / ROOT), Math.ceil((stock.lo[k]! + stock.n[k]!) / ROOT)] as const); this.lo = n.map(a => a[0]) as unknown as V3; this.dims = n.map(a => a[1] - a[0]) as unknown as V3;
  }
  private holds(size: number, x: number, y: number, z: number): boolean {
    const { n, lo, held } = this.stock, from = [x, y, z].map((v, k) => Math.max(v * size - lo[k]!, 0)), to = [x, y, z].map((v, k) => Math.min((v + 1) * size - lo[k]!, n[k]!));
    for (let k = from[2]!; k < to[2]!; k++) for (let j = from[1]!; j < to[1]!; j++) for (let i = from[0]!; i < to[0]!; i++) if (held[(k * n[1]! + j) * n[0]! + i]) return true; return false;
  }
  /** What the block's ground plan makes of the eye. */
  place(e: BrickEye): V3 { const [E, N] = frameAt(this.at.c), on = (a: V3) => a[0] * e.at[0] + a[1] * e.at[1] + a[2] * e.at[2], x = on(E), y = on(N), l = Math.hypot(x, y), k = l < 1e-9 ? this.radiusKm : Math.atan2(l, on(this.at.c)) / l * this.radiusKm; return [x * k, y * k, e.altKm]; }
  /** Walks the tree from the roots, coarse before fine: parts nodes near an eye, and says which bricks are to be poured. */
  want(tree: VtTree, eyes: readonly BrickEye[]): Pour[] {
    if (this.in !== tree || !this.guest) { this.in = tree; this.guest = tree.addGuest(this.lo, this.dims, 0); } const g = this.guest, out: Pour[] = []; this.missing = 0; this.turn++; if (!g) return out;
    const at = eyes.map(e => this.place(e)), wide = 16 * this.stock.cellKm; let row = Array.from({ length: g.dims[0] * g.dims[1] * g.dims[2] }, (_, i) => g.first + i);
    while (row.length) {
      const next: number[] = [];
      for (const n of row) {
        const c = tree.cell(n), size = 1 << (FINEST - tree.level(n)); if (!this.holds(size, ...c)) continue; const name = `${size},${c.join()}`, k = this.kept.get(name); if (k) k.wanted = this.turn; else { this.missing++; if (!this.asked.has(name)) out.push([size, ...c]); }
        if (size === 1) continue; const w = size * wide, near = at.some((p, i) => Math.hypot(...c.map((v, a) => Math.max(v * w - (a === 2 ? 0.5 * this.stock.cellKm : 0) - p[a]!, 0, p[a]! - (v + 1) * w))) < AHEAD * reachOf(this.stock.cellKm, size / 2, eyes[i]!.pix)); if (!near) continue;
        const kids = tree.split(n, true); if (kids) for (let o = 0; o < 8; o++) next.push(kids + o);
      }
      row = next;
    }
    return out;
  }
  ask(q: readonly Pour[]): void { for (const p of q) this.asked.add(p.join()); }
  lost(q: readonly Pour[]): void { for (const p of q) this.asked.delete(p.join()); }
  /** Bricks have come: they are kept here until the next picture begins. */
  take(q: readonly Pour[], got: Poured): void { q.forEach((p, i) => { const name = p.join(), most = got.most[i]!; this.asked.delete(name); this.kept.set(name, { most, slot: null, wanted: this.turn, words: most < -0.75 * p[0] * this.stock.cellKm - 0.05 ? null : got.words.slice(i * TEXELS, (i + 1) * TEXELS) }); }); }
  /** Gives slots to what has come; bricks that no eye wants make room, the longest unwanted first. */
  settle(pool: VtCloudPool): void {
    // The coarse ones first: where room runs out only detail is lost.
    for (const [name, k] of [...this.kept].filter(([, k]) => k.words).sort((a, b) => parseInt(b[0]) - parseInt(a[0]))) {
      let slot = pool.alloc();
      if (slot === null) { let old: [string, Kept] | null = null; for (const e of this.kept) if (e[1].slot !== null && e[1].wanted < this.turn && (!old || e[1].wanted < old[1].wanted)) old = e; if (old) { pool.free(old[1].slot!); this.kept.delete(old[0]); slot = pool.alloc(); } }
      if (slot === null) { this.refused++; this.kept.delete(name); continue; } pool.write(slot, k.words!); k.slot = slot; k.words = null;
    }
    // What is known to be empty costs nothing but its name.
    if (this.kept.size > 20000) for (const [name, k] of this.kept) if (k.slot === null && !k.words && k.wanted < this.turn) this.kept.delete(name);
  }
  /**
   * Writes the slots into the nodes, and the nodes into the table: two words a brick of the finest size. A brick with cloud: bits 0 to 11 its slot, 12 to 14 how often its cells are doubled, 15 set; the second word is the
   * brick over it. Without: bits 16 to 23 how far cloud is from anywhere in it at least, in 1/255 of .7 km, and 24 to 31 how many bricks away the next one with cloud is.
   */
  table(tree: VtTree, into: Uint32Array, first: number): void {
    const { n, lo, held } = this.stock, at = (x: number, y: number, z: number) => first + 2 * ((z * WHERE[1] + y) * WHERE[0] + x), g = this.guest; if (!g || this.in !== tree) return;
    const fill = (size: number, c: readonly number[], a: number, b: number) => { const f = c.map((v, k) => Math.max(v * size - lo[k]!, 0)), t = c.map((v, k) => Math.min((v + 1) * size - lo[k]!, n[k]!)); for (let z = f[2]!; z < t[2]!; z++) for (let y = f[1]!; y < t[1]!; y++) for (let x = f[0]!; x < t[0]!; x++) { const i = at(x, y, z); into[i] = a; into[i + 1] = b; } };
    const walk = (node: number, over: number) => {
      const c = tree.cell(node), doubled = FINEST - tree.level(node), size = 1 << doubled, k = this.kept.get(`${size},${c.join()}`); let mine = over;
      if (k && !k.words) { mine = k.slot === null ? Math.floor(Math.min(-k.most, 0.7) / 0.7 * 255) << 16 : k.slot | doubled << 12 | 0x8000; tree.setWord(node, VtNodeWord.dust, k.slot === null ? packSlotWord(VT_NO_SLOT, { empty: true }) : packSlotWord(k.slot, { resident: true })); fill(size, c, mine, over & 0x8000 ? over : mine); }
      else if ((tree.word(node, VtNodeWord.dust) & VT_SLOT_MASK) !== VT_NO_SLOT) tree.setWord(node, VtNodeWord.dust, packSlotWord(VT_NO_SLOT));
      const kids = tree.word(node, VtNodeWord.child); if (kids) for (let o = 0; o < 8; o++) walk(kids + o, mine);
    };
    for (let i = 0; i < g.dims[0] * g.dims[1] * g.dims[2]; i++) walk(g.first + i, 0);
    // Where no puff writes there is nothing, whatever a coarser brick holds of its neighbours; how near one stands beside it is not known. Then the way to the next brick with cloud, by whole bricks.
    let edge: number[][] = []; const far = new Uint8Array(n[0] * n[1] * n[2]).fill(255), id = (x: number, y: number, z: number) => (z * n[1] + y) * n[0] + x;
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) { const i = at(x, y, z); if (!held[id(x, y, z)]) into[i] = into[i + 1] = 0; if (into[i]! & 0x8000) { far[id(x, y, z)] = 0; edge.push([x, y, z]); } }
    for (let k = 1; edge.length; k++) { const next: number[][] = []; for (const [x, y, z] of edge) for (let q = 0; q < 27; q++) { const a = x! + q % 3 - 1, b = y! + Math.floor(q / 3) % 3 - 1, c = z! + Math.floor(q / 9) - 1; if (a < 0 || b < 0 || c < 0 || a >= n[0] || b >= n[1] || c >= n[2] || far[id(a, b, c)] !== 255) continue; far[id(a, b, c)] = k; next.push([a, b, c]); } edge = next; }
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) { const i = at(x, y, z); if (!(into[i]! & 0x8000)) into[i] = into[i + 1] = (into[i]! | far[id(x, y, z)]! << 24) >>> 0; }
  }
  /** A brick has come that no picture shows yet. */
  get due(): boolean { for (const k of this.kept.values()) if (k.words) return true; return false; }
  leave(pool: VtCloudPool): void { if (this.guest) this.in?.removeGuest(this.guest); for (const k of this.kept.values()) if (k.slot !== null) pool.free(k.slot); this.kept.clear(); this.guest = null; }
}

/** What lends clouds their tree and their bricks: the volume's store, where there is one. */
export interface Ground { readonly ground: VtTree; readonly clouds: VtCloudPool }
/** The blocks of a view on the chip. `pour` asks the worker for bricks of block 0, heaps, or 1, storms. */
export class CloudBricks {
  private readonly blocks: (Bricks | null)[]; private readonly where: GPUTexture; private readonly foot: GPUTexture; private readonly sampler: GPUSampler; private readonly uniforms: GPUBuffer[] = [];
  private busy = 0; private fails = 0; private why: unknown = null; private drawn: VtTree | null = null; private gone = false; private pix = 1e-3;
  /** What the pages leave out. */
  readonly heaps?: { c: V3; km: number }; readonly storms?: { c: V3; km: number };
  constructor(private readonly d: GPUDevice, private readonly world: { radiusKm: number; hours: number }, stocks: readonly (readonly [GrowAt, StockAt] | null)[], private readonly from: () => Ground, private readonly pour: (block: number, q: readonly Pour[]) => Promise<Poured>, private readonly again: () => void) {
    const T = GPUTextureUsage, both = [0, 1].map(i => stocks[i]?.[1].count ? stocks[i]! : null), wide = Math.max(...both.map(b => b?.[1].cells ?? 1)); this.blocks = both.map(b => b && new Bricks(b[1], b[0], world.radiusKm));
    this.where = d.createTexture({ label: 'where grown clouds are', dimension: '3d', format: 'rg32uint', size: [...WHERE], usage: T.TEXTURE_BINDING | T.COPY_DST }); this.sampler = d.createSampler({ label: 'grown clouds', magFilter: 'linear', minFilter: 'linear' });
    this.foot = d.createTexture({ label: 'feet of grown clouds', format: 'r32float', size: [wide, wide, TOWERS], usage: T.TEXTURE_BINDING | T.COPY_DST });
    both.forEach((b, i) => { if (!b) return; const n = b[1].cells; d.queue.writeTexture({ texture: this.foot, origin: [0, 0, i] }, b[1].foot, { bytesPerRow: 4 * n, rowsPerImage: n }, [n, n, 1]); Object.assign(this, { [i ? 'storms' : 'heaps']: { c: b[0].c, km: b[1].reachKm } }); });
  }
  /** Asks for what these eyes want, the coarse ones first. True where all of it is there. */
  want(eyes: readonly BrickEye[]): boolean {
    if (this.gone) return true; this.pix = eyes[0]!.pix; const tree = this.from().ground; let all = true;
    this.blocks.forEach((b, i) => {
      if (!b) return; const q = b.want(tree, eyes); if (b.missing) all = false;
      for (let k = 0; k < q.length && this.busy < 4 && this.fails < FAILS; k += POUR) { const some = q.slice(k, k + POUR); b.ask(some); this.busy++; this.pour(i, some).then(got => { if (!this.gone) { b.take(some, got); this.fails = 0; } }, (e: unknown) => { b.lost(some); this.fails++; this.why = e; }).finally(() => { this.busy--; this.again(); }); }
    });
    return all;
  }
  /** Whether a new picture would show more than the last. */
  get due(): boolean { return this.drawn !== this.from().ground || this.blocks.some(b => b?.due); }
  /** Before a picture: what has come goes to the chip. */
  settle(): void {
    if (!this.due) return; const { ground, clouds } = this.from(), words = new Uint32Array(2 * WHERE[0] * WHERE[1] * WHERE[2]);
    this.blocks.forEach((b, i) => { b?.settle(clouds); b?.table(ground, words, 2 * i * WHERE[0] * WHERE[1] * (WHERE[2] / TOWERS)); }); this.drawn = ground;
    this.d.queue.writeTexture({ texture: this.where }, words, { bytesPerRow: 8 * WHERE[0], rowsPerImage: WHERE[1] }, [...WHERE]);
  }
  /** Until all that an eye wants is there; `write`: and on the chip, where no picture is being made. */
  async whole(eye: BrickEye, write = true): Promise<void> { while (!this.gone && !this.want([eye])) { if (this.fails >= FAILS) throw this.why; await new Promise(r => setTimeout(r, 4)); } if (!this.gone && write) this.settle(); }
  /** Bindings 17 to 20 and 29 for an eye. `use`: passes that may run at the same time for two eyes take settings of their own. */
  entries(eye: BrickEye, flow: V3, use: 0 | 1): GPUBindGroupEntry[] {
    const u = this.uniforms[use] ??= this.d.createBuffer({ label: 'grown clouds', size: TOWER_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), blocks = this.blocks.map((b): GrownAt | null => b && { c: b.at.c, half: b.at.half, cells: b.stock.cells, levels: b.stock.levels, bricks: { lo: b.stock.lo, n: b.stock.n } });
    this.d.queue.writeBuffer(u, 0, towerWords({ ...this.world, eye: eye.at, altKm: eye.altKm, pix: this.pix, flow, blocks }));
    return [{ binding: 17, resource: { buffer: u } }, { binding: 18, resource: this.from().clouds.texture.createView() }, { binding: 19, resource: this.where.createView() }, { binding: 20, resource: this.foot.createView({ dimension: '2d-array' }) }, { binding: 29, resource: this.sampler }];
  }
  get stats() { return { bricks: this.from().clouds.used(), missing: this.blocks.reduce((s, b) => s + (b?.missing ?? 0), 0), refused: this.blocks.reduce((s, b) => s + (b?.refused ?? 0), 0) }; }
  destroy(): void { this.gone = true; const { clouds } = this.from(); for (const b of this.blocks) b?.leave(clouds); for (const t of [this.where, this.foot]) t.destroy(); for (const u of this.uniforms) u?.destroy(); }
}
