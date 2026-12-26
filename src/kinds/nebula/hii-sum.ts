/**
 * Stored sum of all regions (docs/objects/nebulae.md section 10): which nodes of the scene's one octree hold it, and its
 * making. The shaders are hii-sum-fill.wgsl (maker) and hii-sum.wgsl (reader).
 *
 * The regions that are wide on screen form a set. Every node that one of them reaches, refined until its cells are
 * CELLS to the front's radius, holds the sum of all of the set. A new set (a region came near, a map was rebuilt) is
 * made beside the old one over some frames; only when it is whole does the picture fade from one to the other, all
 * nodes and the regions still on the march's list at once, so nothing jumps and nothing is counted twice.
 */
import { computePipeline } from '../../engine/gpu/pipelines';
import { VT_HII_SUM_WGSL } from '../../engine/volume/fill';
import { vtVoxel } from '../../universe/lattice';
import { HiiRows, VtNodeWord } from '../../engine/volume/layout';
import { SUM_AT, type VtTiles } from '../../engine/volume/tiles';
import type { VtTree } from '../../engine/volume/tree';
import type { V3 } from '../../engine/volume/residency';

/** Cells to the mean front's radius, at least; for the widest on screen, more. */
export const SUM_CELLS = 12, SUM_CELLS_NEAR = 24, SUM_NEAR_PX = 500;
/** A region joins the set when its mean front is this many pixels, and leaves it below the second. */
const JOIN_PX = 36, LEAVE_PX = 26;
/** Bricks made a frame, the fade between sets in seconds, regions a brick (hii-sum-fill.wgsl HS_MAX). */
const A_FRAME = 24, FADE_S = 0.3, MOST = 40;
/** Fine texels a side with the apron, half-size ones (four slabs), staging bytes. */
const STORED = 18, HALF = 10, HALF_DEEP = 4 * HALF, ROW = 256, FINE_BYTES = ROW * STORED * STORED, BRICK_BYTES = FINE_BYTES + ROW * HALF * HALF_DEEP;
export const SUM_SLOTS = 3072;
const GRID = [16, 8, SUM_SLOTS / 128] as const, SIDE = [GRID[0] * STORED, GRID[1] * STORED] as const;
const GRID2 = [Math.floor(SIDE[0] / HALF), Math.floor(SIDE[1] / HALF)] as const, DEEP = GRID[2] * STORED;
const SIZE = [...SIDE, DEEP + HALF_DEEP * Math.ceil(SUM_SLOTS / (GRID2[0] * GRID2[1]))] as const;

export interface SumRegion {
  /** Row in vt_tables, centre in the system's units, pc per unit, system. */
  row: number; centre: V3; pc: number; system: number;
  /** Mean front, how far fronts and birth cloud go, its giant cloud (centre from the star, radius, scale; radius 0: none), pc. */
  front: number; lit: number; own: number; giantAt: V3; giant: number; giantScale: number;
  light: number;
  /** Changes when its map does; 0 without one. */
  map: number;
}
interface Brick { slot: number; key: string; regions: SumRegion[] }
type Bricks = Map<number, Brick>;

/** Nodes that hold the sum for `set`, with what reaches each. Breadth first over the scene's tree. */
export function sumNodes(tree: VtTree, set: readonly SumRegion[], cells: (r: SumRegion) => number, pixel: (centre: V3, system: number) => number = () => 0, maxLevel = 16): Map<number, SumRegion[]> {
  const out = new Map<number, SumRegion[]>();
  tree.roots.forEach((root, system) => {
    if (!root) return;
    const { first, dims } = root;
    const own = set.filter(r => r.system === system);
    if (!own.length) return;
    const away = (c: V3, lo: V3, e: number) => Math.hypot(...c.map((x, a) => Math.max(lo[a]! - x, 0, x - lo[a]! - e)));
    const visit = (n: number, cand: SumRegion[]) => {
      const { lo, edge } = tree.box(n), voxel = vtVoxel(tree.level(n));
      let need = Infinity;
      const here = cand.filter(r => {
        const d = away(r.centre, lo, edge) * r.pc, g = r.giant > 0 ? away(r.centre.map((x, a) => x + r.giantAt[a]! / r.pc) as V3, lo, edge) * r.pc : Infinity;
        const lit = d < Math.max(r.lit, r.own), giant = g < r.giant;
        // Fine cells where fronts are; past 1.8 mean fronts only the few longest lobes and the smooth birth cloud.
        if (d < 1.8 * r.front) need = Math.min(need, r.front / cells(r) / r.pc);
        else if (lit) need = Math.min(need, 2 * r.front / cells(r) / r.pc);
        if (giant) need = Math.min(need, r.giantScale / 3 / r.pc);
        return lit || giant;
      });
      if (!here.length) return;
      // No finer than three pixels from here.
      need = Math.max(need, 3 * Math.max(0, pixel(lo.map(x => x + 0.5 * edge) as V3, system)));
      if (voxel <= need || tree.level(n) >= maxLevel) { out.set(n, here.sort((a, b) => b.light - a.light).slice(0, MOST)); return; }
      const c = tree.splitSum(n);
      if (!c) { out.set(n, here.sort((a, b) => b.light - a.light).slice(0, MOST)); return; }
      for (let o = 0; o < 8; o++) visit(c + o, here);
    };
    for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) visit(first + i, own);
  });
  return out;
}

/** Off until its pictures match the live ones (docs/objects/nebulae.md, section 10); it then takes no room among the tiles. TEMP-DEBUG switch. */
export const sumOn = () => (globalThis as { __sum?: boolean }).__sum === true;

export class VtSum {
  readonly ready: Promise<void>;
  private pipe!: GPUComputePipeline;
  private readonly layout: GPUBindGroupLayout;
  private readonly staging: GPUBuffer;
  private free = Array.from({ length: SUM_SLOTS }, (_, i) => SUM_SLOTS - 1 - i);
  private now: Bricks = new Map();
  private next: Bricks | null = null;
  private set: SumRegion[] = [];
  private coming: SumRegion[] = [];
  private queue: [number, Brick][] = [];
  private below = new Set<number>();
  /** What the last plan was made for: planning walks the tree, so only when this changes. */
  private planned = '';
  /** 0..1 while one set hands over to the next. */
  fade = 0;
  /** Bricks made for this scene (telemetry). */
  made = 0;

  constructor(private device: GPUDevice, group: GPUBindGroupLayout, private tiles: VtTiles) {
    if (sumOn()) tiles.room([SIZE[0], SIZE[1], SUM_AT + SIZE[2]]);
    this.staging = device.createBuffer({ label: 'hii sum staging', size: BRICK_BYTES * A_FRAME, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const C = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({ label: 'hii sum', entries: [0, 1, 2].map(binding => ({ binding, visibility: C, buffer: { type: binding < 2 ? 'read-only-storage' as const : 'storage' as const } })) });
    const module = device.createShaderModule({ code: VT_HII_SUM_WGSL, label: 'hii-sum' });
    this.ready = computePipeline(device, 'sum of regions', { layout: device.createPipelineLayout({ bindGroupLayouts: [this.layout, group] }), compute: { module, entryPoint: 'hs_fill' } })
      .then(p => { this.pipe = p; });
  }

  get busy() { return this.next !== null; }
  bricks() { return { held: SUM_SLOTS - this.free.length, slots: SUM_SLOTS, regions: this.set.length, made: this.made, bytes: sumOn() ? 8 * SIZE[0] * SIZE[1] * SIZE[2] : 0 }; }

  /** A new scene: its tree holds no sums yet. */
  reset() {
    this.free = Array.from({ length: SUM_SLOTS }, (_, i) => SUM_SLOTS - 1 - i);
    this.now = new Map(); this.next = null; this.set = []; this.coming = []; this.queue = []; this.below = new Set(); this.planned = ''; this.fade = 0; this.made = 0;
  }

  /** Another scene comes into the same tree: the nodes that stay in it name no sum any more. */
  release(tree: VtTree): void {
    for (const m of [this.now, this.next]) for (const n of m?.keys() ?? []) { tree.setWord(n, VtNodeWord.sum, 0); tree.setWord(n, VtNodeWord.sumNext, 0); }
    for (const n of this.below) tree.setWord(n, VtNodeWord.sumBelow, 0);
    this.reset();
  }

  /** Let go of one galaxy, before the tree takes it out: its bricks are free again, and those of the others stay as they are, also in the middle of a hand-over. */
  leave(tree: VtTree, system: number): void {
    const gone = new Set<Brick>();
    for (const n of tree.nodesOf(system)) {
      for (const m of [this.now, this.next]) { const b = m?.get(n); if (b) { gone.add(b); m!.delete(n); } }
      this.below.delete(n);
    }
    for (const b of gone) this.free.push(b.slot);
    this.queue = this.queue.filter(([, b]) => !gone.has(b));
    this.set = this.set.filter(r => r.system !== system); this.coming = this.coming.filter(r => r.system !== system);
    this.planned = '';
  }

  private wanted(regions: readonly SumRegion[], px: (r: SumRegion) => number) {
    const held = new Set(this.set.map(r => r.row));
    const set = regions.map(r => ({ r, p: px(r) })).filter(x => x.r.map && x.p > (held.has(x.r.row) ? LEAVE_PX : JOIN_PX)).sort((a, b) => b.p - a.p);
    const near = new Set(set.filter(x => x.p > SUM_NEAR_PX).slice(0, 2).map(x => x.r.row));
    return { set, near, key: set.map(x => `${x.r.row}.${x.r.map}${near.has(x.r.row) ? 'n' : ''}`).sort().join() };
  }

  private plan(tree: VtTree, pixel: (centre: V3, system: number) => number, { set, near }: ReturnType<VtSum['wanted']>) {
    // Whole regions only, widest on screen first, until the slots are spent; the old set keeps its own until the hand-over.
    for (;;) {
      const nodes = sumNodes(tree, set.map(x => x.r), r => near.has(r.row) ? SUM_CELLS_NEAR : SUM_CELLS, pixel), next: Bricks = new Map();
      let fresh = 0;
      for (const [n, list] of nodes) {
        const key = list.map(r => `${r.row}.${r.map}`).join(), same = this.now.get(n);
        if (same?.key === key) next.set(n, same); else { fresh++; next.set(n, { slot: -1, key, regions: list }); }
      }
      if (fresh <= this.free.length || !set.length) return { set: set.map(x => x.r), next, fresh };
      if (near.size) near.clear(); else set = set.slice(0, Math.floor(set.length * Math.min(0.9, this.free.length / fresh)));
    }
  }

  private words(tree: VtTree) {
    // Which nodes have a sum somewhere below them.
    const below = new Set<number>();
    for (const m of [this.now, this.next ?? new Map<number, Brick>()]) for (const n of m.keys())
      for (let p = tree.word(n, VtNodeWord.levelParent) >>> 8; p !== 0xffffff && !below.has(p); p = tree.word(p, VtNodeWord.levelParent) >>> 8) below.add(p);
    for (const n of this.below) if (!below.has(n)) tree.setWord(n, VtNodeWord.sumBelow, 0);
    for (const n of below) tree.setWord(n, VtNodeWord.sumBelow, 1);
    this.below = below;
  }
  private mark(tables: GPUBuffer, regions: readonly SumRegion[]) {
    const a = new Set(this.set.map(r => r.row)), b = new Set((this.next ? this.coming : this.set).map(r => r.row));
    for (const r of regions) { const p = HiiRows.part(r.row, 'sum', { held: +a.has(r.row), coming: +b.has(r.row) }); this.device.queue.writeBuffer(tables, p.byte, p.data); }
  }

  /**
   * One frame: plan a new set if this one no longer fits the view, make some of its bricks, or fade to it.
   * `px`: a region's mean front in pixels from here; `sinceS`: seconds since the last frame, Infinity for a camera at rest. Words are set on the CPU tree; the host uploads them after this.
   * True when what the march draws has changed.
   */
  encode(enc: GPUCommandEncoder, group: GPUBindGroup, tree: VtTree, tables: GPUBuffer, regions: readonly SumRegion[], pixel: (centre: V3, system: number) => number, px: (r: SumRegion) => number, sinceS: number): boolean {
    const maps = new Map(regions.map(r => [r.row, r.map]));
    // A map that changed under a set in the making starts it over.
    if (this.next && this.fade === 0 && this.coming.some(r => maps.get(r.row) !== r.map)) this.drop();
    if (!this.next) {
      const want = this.wanted(regions, px);
      if (want.key === this.planned) return false;
      this.planned = want.key;
      const p = this.plan(tree, pixel, want);
      if (!p.fresh && p.next.size === this.now.size && p.set.length === this.set.length) return false;
      this.next = p.next; this.coming = p.set; this.fade = 0; this.queue = [];
      for (const [n, b] of p.next) if (b.slot < 0) { b.slot = this.free.pop()!; this.queue.push([n, b]); }
    }
    if (this.queue.length) {
      const jobs = this.queue.splice(0, A_FRAME);
      this.fill(enc, group, jobs);
      this.made += jobs.length;
      return false;
    }
    if (this.fade === 0) {
      for (const n of this.now.keys()) if (!this.next.has(n)) tree.setWord(n, VtNodeWord.sumNext, 0);
      for (const [n, b] of this.next) tree.setWord(n, VtNodeWord.sumNext, b.slot + 1);
      this.words(tree); this.mark(tables, regions);
      this.fade = 1e-3;
      // A camera at rest gets the new set at once.
      if (sinceS < Infinity) return true;
    }
    this.fade = Math.min(1, this.fade + sinceS / FADE_S);
    if (this.fade < 1) return true;
    // Hand over: the next set is the one in use.
    for (const [n, b] of this.now) if (this.next.get(n) !== b) this.free.push(b.slot);
    for (const n of this.now.keys()) if (!this.next.has(n)) tree.setWord(n, VtNodeWord.sum, 0);
    for (const [n, b] of this.next) tree.setWord(n, VtNodeWord.sum, b.slot + 1);
    this.now = this.next; this.set = this.coming; this.next = null; this.fade = 0;
    this.words(tree); this.mark(tables, regions);
    return true;
  }

  private drop() {
    for (const [n, b] of this.next!) if (this.now.get(n) !== b) this.free.push(b.slot);
    this.next = null; this.queue = []; this.coming = []; this.planned = '';
  }

  private fill(enc: GPUCommandEncoder, group: GPUBindGroup, batch: [number, Brick][]) {
    const d = this.device, jobs = new Uint32Array(4 * batch.length), list: number[] = [];
    batch.forEach(([n, b], i) => { jobs.set([n, b.slot, list.length, b.regions.length], 4 * i); list.push(...b.regions.map(r => r.row)); });
    const U = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
    const jb = d.createBuffer({ label: 'hii sum jobs', size: jobs.byteLength, usage: U }), lb = d.createBuffer({ label: 'hii sum list', size: 4 * list.length, usage: U });
    d.queue.writeBuffer(jb, 0, jobs); d.queue.writeBuffer(lb, 0, new Uint32Array(list));
    const p = enc.beginComputePass({ label: 'hii sum' });
    p.setPipeline(this.pipe);
    p.setBindGroup(0, d.createBindGroup({ layout: this.layout, entries: [{ binding: 0, resource: { buffer: jb } }, { binding: 1, resource: { buffer: lb } }, { binding: 2, resource: { buffer: this.staging } }] }));
    p.setBindGroup(1, group);
    p.dispatchWorkgroups(batch.length);
    p.end();
    const spot = (slot: number, g: readonly [number, number, ...number[]], a: number, deep: number, from: number) => [(slot % g[0]) * a, (Math.floor(slot / g[0]) % g[1]) * a, from + Math.floor(slot / (g[0] * g[1])) * deep];
    batch.forEach(([, b], i) => {
      const at = i * BRICK_BYTES;
      enc.copyBufferToTexture({ buffer: this.staging, offset: at, bytesPerRow: ROW, rowsPerImage: STORED }, { texture: this.tiles.texture, origin: spot(b.slot, GRID, STORED, STORED, SUM_AT) }, [STORED, STORED, STORED]);
      enc.copyBufferToTexture({ buffer: this.staging, offset: at + FINE_BYTES, bytesPerRow: ROW, rowsPerImage: HALF }, { texture: this.tiles.texture, origin: spot(b.slot, GRID2, HALF, HALF_DEEP, SUM_AT + DEEP) }, [HALF, HALF, HALF_DEEP]);
    });
  }

  destroy() { this.staging.destroy(); }
}
