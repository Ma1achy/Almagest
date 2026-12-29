/**
 * CPU node mirror of one tree (BRICKS.md sections 3.2-3.3): the root grid
 * of each system and children stored contiguously, packed exactly as the
 * GPU reads them (layout.ts). The worker and the twin share it.
 */
import { Ranges } from './ranges';
import { unsound } from './sound';
import { VT_LEVEL_BIAS, VT_LEVEL_MAX, vtCellSize } from './lattice';
import {
  VT_NO_PARENT, VT_NO_SLOT, VT_NODE_WORDS, VT_PRIM_FLOATS, VT_SYSTEM_FLOATS, VtNodeWord, VtPrimRows, VtSystemFloat,
  packLevelParent, packSlotWord,
} from './layout';

export interface VtSystemDesc {
  /** World (camera-relative) -> local: rotation rows scaled by 1/scale, then translation (local = R p / s + t). */
  rotation: number[]; // 3x3 row-major, orthonormal
  scale: number;      // world units per local unit
  translation: [number, number, number];
  aabbLo: [number, number, number];
  aabbHi: [number, number, number];
  rootLevel: number;
  maxLevel: number;
  kpcPerUnit: number;
  tableRow: number;
  eyeRow: number;
  key?: [number, number, number, number];
}

/** What stands in the tree beside the galaxies: clouds over a planet (weather/cloud-bricks.ts). Its cells lie on the lattice as theirs do; it has no number among them, no row and no place, and their walks never come to it. */
export interface VtGuest { readonly first: number; readonly dims: readonly [number, number, number]; readonly lo: readonly [number, number, number]; readonly level: number }

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export const floatBits = (x: number) => { f32[0] = x; return u32[0]!; };

/** Nodes there is room for on the graphics card (host.ts). */
export const MAX_NODES = 65536;

export class VtTree {
  constructor(readonly room = MAX_NODES) {}
  /** Nodes that were not parted because the tree was full. The coarse ones stand in for what they would have held. */
  refused = 0;
  nodes = new Uint32Array(VT_NODE_WORDS * 1024);
  private runs = new Ranges();
  /** Nodes in use, the holes of removed systems included. */
  get count(): number { return this.runs.end; }
  /** Nodes handed out to galaxies so far: what is attached to nodes is stale once it grows. `count` does not show it, as holes are filled again. To guests nothing is attached. */
  made = 0;
  /** By number; a removed one leaves a hole that the next takes. */
  systems: (Float32Array | null)[] = [];
  /** First root node and root grid dims per system. */
  roots: ({ first: number; dims: [number, number, number]; lo: [number, number, number]; level: number } | null)[] = [];

  private grow(n: number) {
    if (n * VT_NODE_WORDS <= this.nodes.length) return;
    const next = new Uint32Array(Math.max(n * VT_NODE_WORDS, this.nodes.length * 2));
    next.set(this.nodes);
    this.nodes = next;
  }
  private take(n: number, least = 0, guest = false): number {
    const first = this.runs.take(n, least);
    if (!guest) this.made += n;
    this.grow(this.count);
    return first;
  }
  private init(n: number, level: number, ix: number, iy: number, iz: number, parent: number) {
    const b = n * VT_NODE_WORDS;
    this.nodes.fill(0, b, b + VT_NODE_WORDS);
    this.nodes[b] = ix >>> 0; this.nodes[b + 1] = iy >>> 0; this.nodes[b + 2] = iz >>> 0;
    this.nodes[b + VtNodeWord.levelParent] = packLevelParent(level, parent);
    this.nodes[b + VtNodeWord.dust] = packSlotWord(VT_NO_SLOT);
    this.nodes[b + VtNodeWord.star] = packSlotWord(VT_NO_SLOT);
    this.nodes[b + VtNodeWord.scaleDust] = floatBits(1);
    this.nodes[b + VtNodeWord.scaleStar] = floatBits(1);
    if (n < this.uploaded) this.renewed.add(n);
  }

  /** Add a system with its dense root grid covering the AABB, in the first free place; returns its number. */
  addSystem(d: VtSystemDesc): number {
    const bad = unsound({ rotation: d.rotation, 'scale and its inverse': [d.scale, 1 / d.scale], translation: d.translation,
      'low corner': d.aabbLo, 'high corner': d.aabbHi, 'kpc per unit': [d.kpcPerUnit] });
    const hole = this.systems.indexOf(null), number = hole < 0 ? this.systems.length : hole;
    if (bad) throw new RangeError(`vt: galaxy ${number} refused, its ${bad}`);
    const e = vtCellSize(d.rootLevel);
    const lo = d.aabbLo.map(x => Math.floor(x / e)) as [number, number, number];
    const hi = d.aabbHi.map(x => Math.ceil(x / e)) as [number, number, number];
    const dims = [0, 1, 2].map(i => Math.max(1, hi[i]! - lo[i]!)) as [number, number, number];
    // The whole numbers of a walk: a wrong root node, grid or level sends it round without an end.
    const whole = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi, I = 2 ** 31 - 1;
    const wrong = !whole(d.rootLevel, 1 - VT_LEVEL_BIAS, VT_LEVEL_MAX) ? `root level is ${d.rootLevel}`
      : !whole(d.maxLevel, 1 - VT_LEVEL_BIAS, VT_LEVEL_MAX) ? `finest level is ${d.maxLevel}`
      : ![0, 1, 2].every(i => d.aabbLo[i]! < d.aabbHi[i]! && whole(lo[i]!, -I, I) && whole(hi[i]!, -I, I)) ? `box is ${d.aabbLo.join(', ')} to ${d.aabbHi.join(', ')}`
      : this.count + dims[0] * dims[1] * dims[2] > this.room ? `root grid is ${dims.join(' by ')} from node ${this.count}` : '';
    if (wrong) throw new RangeError(`vt: galaxy ${number} refused, its ${wrong}`);
    const first = this.take(dims[0] * dims[1] * dims[2]);
    let at = first;
    for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) {
      this.init(at++, d.rootLevel, lo[0] + x, lo[1] + y, lo[2] + z, VT_NO_PARENT);
    }
    this.roots[number] = { first, dims, lo, level: d.rootLevel };
    this.place(number, d);
    return number;
  }

  /** Where a galaxy stands and which rows it reads. Its box is the one it came with: its nodes stay as they are. */
  place(number: number, d: VtSystemDesc): void {
    const { first, dims, lo, level } = this.roots[number]!, e = vtCellSize(level);
    const s = new Float32Array(VT_SYSTEM_FLOATS);
    const R = d.rotation, k = 1 / d.scale;
    // local_from_view columns: R^T rows... local = (R p) / scale + t, so column c = R[:, c] / scale.
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) s[VtSystemFloat.localFromView + 4 * c + r] = R[3 * r + c]! * k;
    for (let r = 0; r < 3; r++) s[VtSystemFloat.localFromView + 12 + r] = d.translation[r]!;
    // view_from_local: p = scale R^T (l - t).
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) s[VtSystemFloat.viewFromLocal + 4 * c + r] = R[3 * c + r]! * d.scale;
    for (let r = 0; r < 3; r++) {
      let v = 0;
      for (let c = 0; c < 3; c++) v -= R[3 * c + r]! * d.scale * d.translation[c]!;
      s[VtSystemFloat.viewFromLocal + 12 + r] = v;
    }
    s.set([...d.aabbLo, e], VtSystemFloat.aabbLo);
    s.set([...d.aabbHi, d.kpcPerUnit], VtSystemFloat.aabbHi);
    // Integer fields through integer views: an i32 such as -1 is a NaN as a
    // float, and NaN payloads do not survive a round trip through a JS number.
    const su = new Uint32Array(s.buffer), si = new Int32Array(s.buffer);
    su.set([first, dims[0], dims[1], dims[2]], VtSystemFloat.root);
    si.set([lo[0], lo[1], lo[2], d.rootLevel], VtSystemFloat.rootLo);
    su.set([d.tableRow, d.eyeRow, 0, d.maxLevel + VT_LEVEL_BIAS], VtSystemFloat.tables);
    su.set(d.key ?? [number, 0, 0, 0], VtSystemFloat.key);
    this.systems[number] = s;
  }

  /** New numbers: `from[i]` had been the number of what is now i. A number without one is a hole, for addSystem. No node knows its galaxy's number. */
  arrange(from: readonly (number | undefined)[]): void {
    const { systems, roots } = this, of = <T>(l: (T | null)[]) => from.map(n => n === undefined ? null : l[n] ?? null);
    const lost = systems.findIndex((s, i) => s && !from.includes(i));
    if (lost >= 0) throw new Error(`vt: galaxy ${lost} is in the tree and has no number any more`);
    this.systems = of(systems); this.roots = of(roots);
  }

  /** The runs of nodes a system holds: its root grid, and eight for each divided node, whether the dust or only the stored sum reads them. */
  private *runsOf(system: number): Generator<{ first: number; n: number }> { const r = this.roots[system]; if (r) yield* this.runsUnder(r); }
  private *runsUnder(r: VtGuest): Generator<{ first: number; n: number }> {
    const stack = [{ first: r.first, n: r.dims[0] * r.dims[1] * r.dims[2] }];
    for (let s = stack.pop(); s; s = stack.pop()) {
      yield s;
      for (let n = s.first; n < s.first + s.n; n++) {
        const c = this.word(n, VtNodeWord.child) || this.word(n, VtNodeWord.sumChild);
        if (c) stack.push({ first: c, n: 8 });
      }
    }
  }
  *nodesOf(system: number): Generator<number> { for (const { first, n } of this.runsOf(system)) for (let i = 0; i < n; i++) yield first + i; }

  /** Take a system out; its nodes go to whoever comes next. What others keep by node is released first (VtResidency.drop). */
  removeSystem(system: number): void {
    this.empty(this.runsOf(system));
    this.systems[system] = this.roots[system] = null;
  }
  private empty(runs: Iterable<{ first: number; n: number }>): void {
    for (const { first, n } of [...runs]) {
      this.nodes.fill(0, first * VT_NODE_WORDS, (first + n) * VT_NODE_WORDS);
      this.runs.give(first, n);
    }
  }

  /** The guests that stand here. */
  readonly guests = new Set<VtGuest>();
  /** A root grid for a guest, x fastest from the cell `lo` on. Null if the tree has no room for it. */
  addGuest(lo: readonly [number, number, number], dims: readonly [number, number, number], level: number): VtGuest | null {
    const n = dims[0] * dims[1] * dims[2]; if (!this.runs.fits(n, this.room, 1)) { this.refused++; return null; }
    const first = this.take(n, 1, true), g: VtGuest = { first, dims: [...dims], lo: [...lo], level }; let at = first;
    for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) this.init(at++, level, lo[0] + x, lo[1] + y, lo[2] + z, VT_NO_PARENT);
    this.guests.add(g); return g;
  }
  removeGuest(g: VtGuest): void { if (this.guests.delete(g)) this.empty(this.runsUnder(g)); }

  /**
   * Node words changed since the host last uploaded (word indices). The GPU
   * owns some fields once a fill lands (resident bit, scales, bounds), so the
   * host uploads changed words, never whole records of filled nodes.
   */
  dirty = new Set<number>();
  /** Nodes the GPU holds that now belong to another box: uploaded whole. */
  renewed = new Set<number>();
  /** Nodes below this index exist on the GPU. */
  uploaded = 0;
  word(n: number, w: number) { return this.nodes[n * VT_NODE_WORDS + w]!; }
  setWord(n: number, w: number, v: number) {
    const i = n * VT_NODE_WORDS + w;
    if (this.nodes[i] === v >>> 0) return;
    this.nodes[i] = v >>> 0;
    if (n < this.uploaded) this.dirty.add(i);
  }
  level(n: number) { return (this.word(n, VtNodeWord.levelParent) & 0xff) - VT_LEVEL_BIAS; }
  cell(n: number): [number, number, number] { return [this.word(n, 0) | 0, this.word(n, 1) | 0, this.word(n, 2) | 0]; }
  box(n: number): { lo: [number, number, number]; edge: number } {
    const e = vtCellSize(this.level(n));
    return { lo: this.cell(n).map(c => c * e) as [number, number, number], edge: e };
  }

  /** Create the 8 children of n contiguously (x fastest); returns the first, or 0 if the tree is full: n then stands for them. `guest`: n is one of a guest's. */
  split(n: number, guest = false): number {
    const existing = this.word(n, VtNodeWord.child);
    if (existing) return existing;
    const first = this.kids(n, guest);
    if (first) this.setWord(n, VtNodeWord.child, first);
    return first;
  }

  /** The children as the stored sum alone reads them: there, but unseen by the dust until it splits the node too. */
  splitSum(n: number): number {
    const existing = this.word(n, VtNodeWord.child) || this.word(n, VtNodeWord.sumChild);
    if (existing) return existing;
    const first = this.kids(n);
    if (first) this.setWord(n, VtNodeWord.sumChild, first);
    return first;
  }

  private kids(n: number, guest = false): number {
    if (this.word(n, VtNodeWord.sumChild)) return this.word(n, VtNodeWord.sumChild);
    // A child's number of 0 means none, here and in the shaders: only a root grid may begin with the first node.
    if (!this.runs.fits(8, this.room, 1)) { this.refused++; return 0; }
    const first = this.take(8, 1, guest);
    const [x, y, z] = this.cell(n), l = this.level(n) + 1;
    for (let o = 0; o < 8; o++) this.init(first + o, l, 2 * x + (o & 1), 2 * y + ((o >> 1) & 1), 2 * z + ((o >> 2) & 1), n);
    return first;
  }

  systemBuffer(): Float32Array {
    const out = new Float32Array(Math.max(1, this.systems.length) * VT_SYSTEM_FLOATS);
    this.systems.forEach((s, i) => { if (s) out.set(s, i * VT_SYSTEM_FLOATS); });
    return out;
  }
  nodeBuffer(): Uint32Array { return this.nodes.subarray(0, Math.max(1, this.count) * VT_NODE_WORDS); }
}

/** Pack prims (layout.ts VtPrim, 24 floats). */
export function packPrim(out: Float32Array, i: number, p: {
  centre: [number, number, number]; kind: number; rows?: number[][]; params?: number[]; params2?: number[];
}) {
  const b = i * VT_PRIM_FLOATS;
  out.set(p.centre, b);
  new Uint32Array(out.buffer, out.byteOffset)[b + VtPrimRows.float('centre', 'kind')] = p.kind >>> 0;
  (p.rows ?? [[0, 0, 0], [0, 0, 0], [0, 0, 0]]).forEach((r, c) => out.set(r, b + VtPrimRows.float('frame') + 4 * c));
  out.set(p.params ?? [0, 0, 0, 0], b + VtPrimRows.float('params'));
  out.set(p.params2 ?? [0, 0, 0, 0], b + VtPrimRows.float('params2'));
}
