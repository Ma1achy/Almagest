import { broken, failed, succeeded, type Result } from '../../../core/result';
import type { RootRun } from '../../../universe/web/octree';
import { TREE_ROOM } from './budget';
import { Ranges } from './ranges';
import { unsound } from '../sound';
import { VT_LEVEL_BIAS, VT_LEVEL_MAX, vtCellSize } from '../../../universe/web/lattice';
import {
  VT_NO_PARENT, VT_NO_SLOT, VT_NODE_WORDS, VT_SYSTEM_FLOATS, VtNodeWord, VtSystemFloat,
  packLevelParent, packSlotWord,
} from '../layout';

export interface VtSystemDesc {
  rotation: number[]; // 3x3 row-major, orthonormal
  scale: number;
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

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export const floatBits = (x: number) => { f32[0] = x; return u32[0]!; };

export const MAX_NODES = TREE_ROOM.nodes;

export type RootFault =
  | { kind: 'bounds'; number: number; message: string }
  | { kind: 'room'; number: number; requested: number; room: number; message: string };

export class VtTree {
  constructor(readonly room = MAX_NODES) {}
  refused = 0;
  nodes = new Uint32Array(VT_NODE_WORDS * 1024);
  primKinds = new Uint16Array(1024);
  private runs = new Ranges();
  get count(): number { return this.runs.end; }
  made = 0;
  systems: (Float32Array | null)[] = [];
  roots: (RootRun | null)[] = [];

  private grow(n: number) {
    if (n * VT_NODE_WORDS <= this.nodes.length) return;
    const next = new Uint32Array(Math.max(n * VT_NODE_WORDS, this.nodes.length * 2));
    next.set(this.nodes);
    this.nodes = next;
    const kinds = new Uint16Array(next.length / VT_NODE_WORDS);
    kinds.set(this.primKinds);
    this.primKinds = kinds;
  }
  private take(n: number, least = 0): number {
    const first = this.runs.take(n, least);
    this.made += n;
    this.grow(this.count);
    return first;
  }
  private init(n: number, level: number, ix: number, iy: number, iz: number, parent: number) {
    const b = n * VT_NODE_WORDS;
    this.primKinds[n] = 0;
    this.nodes.fill(0, b, b + VT_NODE_WORDS);
    this.nodes[b] = ix >>> 0; this.nodes[b + 1] = iy >>> 0; this.nodes[b + 2] = iz >>> 0;
    this.nodes[b + VtNodeWord.levelParent] = packLevelParent(level, parent);
    this.nodes[b + VtNodeWord.dust] = packSlotWord(VT_NO_SLOT);
    this.nodes[b + VtNodeWord.star] = packSlotWord(VT_NO_SLOT);
    this.nodes[b + VtNodeWord.scaleDust] = floatBits(1);
    this.nodes[b + VtNodeWord.scaleStar] = floatBits(1);
    if (n < this.uploaded) this.renewed.add(n);
  }

  addSystem(d: VtSystemDesc): Result<number, RootFault> {
    const bad = unsound({ rotation: d.rotation, 'scale and its inverse': [d.scale, 1 / d.scale], translation: d.translation,
      'low corner': d.aabbLo, 'high corner': d.aabbHi, 'kpc per unit': [d.kpcPerUnit] });
    const hole = this.systems.indexOf(null), number = hole < 0 ? this.systems.length : hole;
    const refusal = (why: string) => `vt: galaxy ${number} refused, its ${why}`;
    if (bad) return failed({ kind: 'bounds', number, message: refusal(bad) });
    const e = vtCellSize(d.rootLevel);
    const lo = d.aabbLo.map(x => Math.floor(x / e)) as [number, number, number];
    const hi = d.aabbHi.map(x => Math.ceil(x / e)) as [number, number, number];
    const dims = [0, 1, 2].map(i => Math.max(1, hi[i]! - lo[i]!)) as [number, number, number];
    const whole = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi, I = 2 ** 31 - 1;
    const wrong = !whole(d.rootLevel, 1 - VT_LEVEL_BIAS, VT_LEVEL_MAX) ? `root level is ${d.rootLevel}`
      : !whole(d.maxLevel, 1 - VT_LEVEL_BIAS, VT_LEVEL_MAX) ? `finest level is ${d.maxLevel}`
      : ![0, 1, 2].every(i => d.aabbLo[i]! < d.aabbHi[i]! && whole(lo[i]!, -I, I) && whole(hi[i]!, -I, I)) ? `box is ${d.aabbLo.join(', ')} to ${d.aabbHi.join(', ')}`
      : '';
    if (wrong) return failed({ kind: 'bounds', number, message: refusal(wrong) });
    const requested = dims[0] * dims[1] * dims[2];
    if (!this.runs.fits(requested, this.room)) {
      this.refused++;
      return failed({ kind: 'room', number, requested, room: this.room, message: refusal(`root grid is ${dims.join(' by ')} from node ${this.count}`) });
    }
    const first = this.take(requested);
    let at = first;
    for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++) {
      this.init(at++, d.rootLevel, lo[0] + x, lo[1] + y, lo[2] + z, VT_NO_PARENT);
    }
    this.roots[number] = { first, dims, lo, level: d.rootLevel };
    this.place(number, d);
    return succeeded(number);
  }

  place(number: number, d: VtSystemDesc): void {
    const { first, dims, lo, level } = this.roots[number]!, e = vtCellSize(level);
    const s = new Float32Array(VT_SYSTEM_FLOATS);
    const R = d.rotation, k = 1 / d.scale;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) s[VtSystemFloat.localFromView + 4 * c + r] = R[3 * r + c]! * k;
    for (let r = 0; r < 3; r++) s[VtSystemFloat.localFromView + 12 + r] = d.translation[r]!;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) s[VtSystemFloat.viewFromLocal + 4 * c + r] = R[3 * c + r]! * d.scale;
    for (let r = 0; r < 3; r++) {
      let v = 0;
      for (let c = 0; c < 3; c++) v -= R[3 * c + r]! * d.scale * d.translation[c]!;
      s[VtSystemFloat.viewFromLocal + 12 + r] = v;
    }
    s.set([...d.aabbLo, e], VtSystemFloat.aabbLo);
    s.set([...d.aabbHi, d.kpcPerUnit], VtSystemFloat.aabbHi);
    const su = new Uint32Array(s.buffer), si = new Int32Array(s.buffer);
    su.set([first, dims[0], dims[1], dims[2]], VtSystemFloat.root);
    si.set([lo[0], lo[1], lo[2], d.rootLevel], VtSystemFloat.rootLo);
    su.set([d.tableRow, d.eyeRow, 0, d.maxLevel + VT_LEVEL_BIAS], VtSystemFloat.tables);
    su.set(d.key ?? [number, 0, 0, 0], VtSystemFloat.key);
    this.systems[number] = s;
  }

  arrange(from: readonly (number | undefined)[]): void {
    const { systems, roots } = this, of = <T>(l: (T | null)[]) => from.map(n => n === undefined ? null : l[n] ?? null);
    const lost = systems.findIndex((s, i) => s && !from.includes(i));
    if (lost >= 0) broken(`vt: galaxy ${lost} is in the tree and has no number any more`);
    this.systems = of(systems); this.roots = of(roots);
  }

  private *runsOf(system: number): Generator<{ first: number; n: number }> {
    const r = this.roots[system];
    if (!r) return;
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

  removeSystem(system: number): void {
    for (const { first, n } of [...this.runsOf(system)]) {
      this.nodes.fill(0, first * VT_NODE_WORDS, (first + n) * VT_NODE_WORDS);
      this.runs.give(first, n);
    }
    this.systems[system] = this.roots[system] = null;
  }

  dirty = new Set<number>();
  renewed = new Set<number>();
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

  split(n: number): number {
    const existing = this.word(n, VtNodeWord.child);
    if (existing) return existing;
    const first = this.kids(n);
    if (first) this.setWord(n, VtNodeWord.child, first);
    return first;
  }

  splitSum(n: number): number {
    const existing = this.word(n, VtNodeWord.child) || this.word(n, VtNodeWord.sumChild);
    if (existing) return existing;
    const first = this.kids(n);
    if (first) this.setWord(n, VtNodeWord.sumChild, first);
    return first;
  }

  private kids(n: number): number {
    if (this.word(n, VtNodeWord.sumChild)) return this.word(n, VtNodeWord.sumChild);
    if (!this.runs.fits(8, this.room, 1)) { this.refused++; return 0; }
    const first = this.take(8, 1);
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
