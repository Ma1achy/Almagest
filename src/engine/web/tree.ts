import { PC_PER_KM, UNIVERSE_CELL_PC, type Vec3 } from '../../core/camera/frames';
import { pickRows } from '../../universe/catalogue/entries';
import { COARSEST } from '../../universe/address/field';
import { DEEPEST, LEAST } from '../../universe/catalogue/hosts';
import { ENTRY_BYTES, type FarEntries, type LatticeCell } from '../../universe/interface';
import { FINEST } from '../../universe/web/tree';
import { levelColour } from '../debug-picture/cells';
import { Shape } from '../debug-picture/scene';
import { EMERGE_SHAPE_BIT, GROW_S, growFrom, lightBits } from '../level/growth';

const KIND_COUNT = 9;
export const MARK_STRIDE = 12;
// source: 16 most massive haloes kept individually per cell; cells of <= 24 galaxies draw directly without 64-subcell summaries
const TOP_MASSIVE = 16;
const DIRECT_LEAF_MAX = 24;
export const STANDS_SLOT = 2 ** 30;
// source: flat.wgsl Mark.shape bit 3 (8u) flags emerging web marks; bits 0..2 hold Shape
export type GrowsFrom = (address: Int32Array) => Vec3 | undefined;
interface Growth { from: GrowsFrom; bornS: number }

const FORM_COLOURS = Array.from({ length: KIND_COUNT }, (_, i) => levelColour(i, 0, KIND_COUNT - 1));
// source: flight-marks.ts minimum light and logarithmic halo-mass floor/ceiling from universe/catalogue/hosts.ts
const DIMMEST = 0.12;
// source: universe/census/galaxy.ts r-band luminosity at LEAST[2] (4e9 Msun) and LEAST[0] (3e11 Msun)
const LIGHT_FLOOR_SUN = 1e7;
const LIGHT_TOP_SUN = 4e9;

const pcToMetres = (lengthPc: number) => lengthPc * 1000 / PC_PER_KM;
export const mpcToMetres = (lengthMpc: number) => pcToMetres(lengthMpc * UNIVERSE_CELL_PC);

function haloStrength(haloMassSun: number) {
  return Math.min(1, Math.log1p(haloMassSun / LEAST[2]) / Math.log1p(LEAST[0] / LEAST[2]));
}

export function lightStrength(lightSun: number) {
  return Math.min(1, Math.log1p(lightSun / LIGHT_FLOOR_SUN) / Math.log1p(LIGHT_TOP_SUN / LIGHT_FLOOR_SUN));
}

export function packFormColour(form: number, strength: number) {
  const ink = FORM_COLOURS[form] ?? FORM_COLOURS[0]!;
  const bright = DIMMEST + (1 - DIMMEST) * strength;
  const channel = (shift: number) => Math.round(((ink >> shift) & 255) * bright) << shift;
  return (0xff000000 | channel(16) | channel(8) | channel(0)) >>> 0;
}

function mixFormColour(lightByForm: Float64Array, totalLight: number, strength: number) {
  const bright = DIMMEST + (1 - DIMMEST) * strength;
  if (!(totalLight > 0)) return packFormColour(0, strength);
  let r = 0, g = 0, b = 0;
  for (let f = 0; f < KIND_COUNT; f++) {
    const share = lightByForm[f]! / totalLight;
    if (!(share > 0)) continue;
    const ink = FORM_COLOURS[f]!;
    r += ((ink >> 0) & 255) * share;
    g += ((ink >> 8) & 255) * share;
    b += ((ink >> 16) & 255) * share;
  }
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * bright)));
  return (0xff000000 | (ch(b) << 16) | (ch(g) << 8) | ch(r)) >>> 0;
}

interface Moments {
  count: number;
  light: number;
  lx: number;
  ly: number;
  lz: number;
  lSq: number;
  forms: Float64Array;
}

function emptyMoments(): Moments {
  return { count: 0, light: 0, lx: 0, ly: 0, lz: 0, lSq: 0, forms: new Float64Array(KIND_COUNT) };
}

function addGalaxyMoment(m: Moments, x: number, y: number, z: number, light: number, form: number) {
  const w = light > 0 ? light : 1;
  m.count++;
  m.light += w;
  m.lx += w * x;
  m.ly += w * y;
  m.lz += w * z;
  m.lSq += w * (x * x + y * y + z * z);
  m.forms[form]! += w;
}

function addMoments(into: Moments, from: Moments) {
  if (!from.count) return;
  into.count += from.count;
  into.light += from.light;
  into.lx += from.lx;
  into.ly += from.ly;
  into.lz += from.lz;
  into.lSq += from.lSq;
  for (let f = 0; f < KIND_COUNT; f++) into.forms[f]! += from.forms[f]!;
}

interface SummaryMark {
  readonly subIdx: number;
  readonly count: number;
  readonly middleMpc: Vec3;
  readonly spreadMpc: number;
  readonly summedLightSun: number;
  readonly colour: number;
  readonly sizePx: number;
}

interface BuiltMarks {
  readonly words: Uint32Array<ArrayBuffer>;
  readonly markCount: number;
  readonly standsFor: number;
  readonly summedLightSun: number;
  readonly counts: Uint32Array;
  readonly summaries: readonly SummaryMark[];
  spaceIndex: number;
}

export interface WebNode {
  readonly index: number;
  readonly level: number;
  readonly cell: Vec3;
  readonly key: number;
  loX: number; loY: number; loZ: number;
  hiX: number; hiY: number; hiZ: number;
  midX: number; midY: number; midZ: number;
  halfX: number; halfY: number; halfZ: number;
  radiusMpc: number;
  radiusM: number;
  errorMpc: number;
  errorM: number;
  firstDelivery: number;
  lastDelivery: number;
  readonly moments: Moments;
  readonly children: WebNode[];
  top: Int32Array;
  /** Of a finest cell: the numbers of its galaxies. */ own?: number[];
  octants?: Moments[];
  sub64?: Moments[];
  parent?: WebNode;
  closedMarks?: BuiltMarks;
  openMarks?: BuiltMarks;
  closedCell?: WebCell;
  openCell?: WebCell;
  closedChildren?: WebCell[];
  subPlaces?: Float64Array;
  topSet?: Set<number>;
  members?: Int32Array;
}

export interface WebCell {
  readonly address: string;
  readonly slot: number;
  readonly level: number;
  readonly node: WebNode;
  readonly resolved: boolean;
  /** Its marks alone: its galaxies are asked for beside it. */ readonly marks?: WebCell;
}

/** Unique among cells that lie within 1024 of each other on every axis, and in the same order for those within 512 of the middle. */
const tileKey30 = (tx: number, ty: number, tz: number) =>
  ((tx + 512) & 1023) + (((ty + 512) & 1023) << 10) + (((tz + 512) & 1023) << 20);

/** Marks sent to the page before it is told to drop them all and take only those drawn. 48 bytes each. */
const ANEW_MARKS = 4_000_000;

interface Sent { mask: Uint8Array; epoch: number; cursor: number; marks: number; drawn: number }

function lagrangian12(gLevel: number, addr: number, tieBit = 0) {
  const shift = DEEPEST - gLevel;
  // source: peaks.ts:62 centres peak cells [6..9] on addr * h; hosts.ts:239,244 shifts law cells [10..12] by +0.5 Mpc (+4 eighth-Mpc)
  if (gLevel <= FINEST) return (addr << shift) - (tieBit & 1);
  return (addr << shift) + (shift > 0 ? 1 << (shift - 1) : 0) - 4;
}

type WebStyle = 'web' | 'neighbours';

export class WebTree {
  originCell: Vec3;
  readonly unitMpc: number;
  readonly style: WebStyle;
  private capacity = 0;
  /** Galaxies held. */ count = 0;
  /** One past the highest number in use. */ private high = 0;
  deliveries = 0;
  xMpc = new Float32Array(0);
  yMpc = new Float32Array(0);
  zMpc = new Float32Array(0);
  /** Places on the universe's own axes, Mpc: what the places above are made from, about any origin. */
  private places = new Float64Array(0);
  haloMassSun = new Float32Array(0);
  lightSun = new Float32Array(0);
  form = new Uint8Array(0);
  tile12X = new Int32Array(0);
  tile12Y = new Int32Array(0);
  tile12Z = new Int32Array(0);
  sub12 = new Uint8Array(0);
  delivery = new Int32Array(0);
  /** Of each delivery that is held: its galaxies' numbers, and their addresses, 7 numbers each (universe/interface.ts FarEntries). */
  private readonly blocks = new Map<number, { first: number; count: number; address?: Int32Array; tile: string; growth?: Growth }>();
  private readonly tiles = new Map<string, number[]>();
  /** Numbers that are free, as runs in order. */ private spare: { first: number; count: number }[] = [];

  roots: WebNode[] = [];
  private readonly leaves = new Map<number, { cell: Vec3; members: number[] }>();
  private readonly at = Array.from({ length: DEEPEST + 1 }, () => new Map<number, WebNode>());
  private dirty = new Map<number, Vec3>();
  private freeIndices: number[] = [];
  private indices = 0;
  /** Slots whose marks are no longer those that were sent. */ private retired: number[] = [];
  private epoch = 0;
  visStamp = new Int32Array(0);
  visState = new Int8Array(0);
  private stamp = 0;
  private readonly sentSets = new WeakMap<Set<number>, Sent>();

  constructor(originCell: Vec3 = [0, 0, 0], unitPc = 1, style: WebStyle = 'web') {
    this.originCell = [...originCell];
    this.unitMpc = unitPc / UNIVERSE_CELL_PC;
    this.style = style;
  }

  /** Every node, coarse or fine. */
  get nodes(): WebNode[] { return this.at.flatMap(level => [...level.values()]); }
  /** Sizes of all that is kept, to see that they stay bounded. */
  get held() {
    return { galaxies: this.count, numbers: this.high, capacity: this.capacity, tiles: this.tiles.size, leaves: this.leaves.size,
      nodes: this.indices - this.freeIndices.length, indices: this.indices, retired: this.retired.length };
  }

  private reserve(need: number) {
    if (need <= this.capacity) return;
    const next = Math.max(need, this.capacity ? 2 * this.capacity : 1024);
    const grow = <T extends Float32Array | Float64Array | Uint8Array | Int32Array>(
      old: T, Make: new (n: number) => T, wide = 1,
    ) => {
      const arr = new Make(wide * next);
      arr.set(old.subarray(0, wide * this.high) as never);
      return arr;
    };
    this.xMpc = grow(this.xMpc, Float32Array);
    this.yMpc = grow(this.yMpc, Float32Array);
    this.zMpc = grow(this.zMpc, Float32Array);
    this.places = grow(this.places, Float64Array, 3);
    this.haloMassSun = grow(this.haloMassSun, Float32Array);
    this.lightSun = grow(this.lightSun, Float32Array);
    this.form = grow(this.form, Uint8Array);
    this.tile12X = grow(this.tile12X, Int32Array);
    this.tile12Y = grow(this.tile12Y, Int32Array);
    this.tile12Z = grow(this.tile12Z, Int32Array);
    this.sub12 = grow(this.sub12, Uint8Array);
    this.delivery = grow(this.delivery, Int32Array);
    this.capacity = next;
  }

  /** A run of free numbers, the first that is long enough. */
  private take(n: number) {
    const run = this.spare.find(r => r.count >= n);
    if (run) {
      const first = run.first;
      run.first += n;
      run.count -= n;
      if (!run.count) this.spare.splice(this.spare.indexOf(run), 1);
      return first;
    }
    this.reserve(this.high + n);
    this.high += n;
    return this.high - n;
  }

  private release(first: number, count: number) {
    const all = this.spare;
    let i = 0;
    while (i < all.length && all[i]!.first < first) i++;
    all.splice(i, 0, { first, count });
    if (all[i + 1] && first + count === all[i + 1]!.first) all[i]!.count += all.splice(i + 1, 1)[0]!.count;
    if (i && all[i - 1]!.first + all[i - 1]!.count === first) { all[i - 1]!.count += all.splice(i, 1)[0]!.count; i--; }
    const last = all[all.length - 1]!;
    if (last.first + last.count === this.high) { this.high = last.first; all.pop(); }
  }

  private place(g: number, x: number, y: number, z: number) {
    this.places[3 * g] = x;
    this.places[3 * g + 1] = y;
    this.places[3 * g + 2] = z;
    this.xMpc[g] = x - this.originCell[0];
    this.yMpc[g] = y - this.originCell[1];
    this.zMpc[g] = z - this.originCell[2];
  }

  /** Puts a galaxy into its finest cell, by its place in lattice cells of level 12. */
  private bin(g: number, lx12: number, ly12: number, lz12: number) {
    const tx = lx12 >> 6, ty = ly12 >> 6, tz = lz12 >> 6, k = tileKey30(tx, ty, tz);
    this.tile12X[g] = tx;
    this.tile12Y[g] = ty;
    this.tile12Z[g] = tz;
    this.sub12[g] = (((lx12 >> 4) & 3) << 4) | (((ly12 >> 4) & 3) << 2) | ((lz12 >> 4) & 3);
    let leaf = this.leaves.get(k);
    if (!leaf) this.leaves.set(k, leaf = { cell: [tx, ty, tz], members: [] });
    leaf.members.push(g);
    this.dirty.set(k, leaf.cell);
  }

  /** Of the rows of a tile that is held already, those whose galaxies are not: the same tile may come again, whole or as another part of it. */
  private unheld(tile: string, rows: FarEntries) {
    const had = this.tiles.get(tile);
    if (!had) return rows;
    const names = new Set<string>(), name = (address: Int32Array, i: number) => address.subarray(7 * i, 7 * i + 7).join();
    for (const d of had) {
      const { count, address } = this.blocks.get(d)!;
      for (let i = 0; i < count; i++) names.add(name(address!, i));
    }
    const fresh: number[] = [];
    for (let i = 0; i < rows.count; i++) if (!names.has(name(rows.address, i))) fresh.push(i);
    return fresh.length === rows.count ? rows : pickRows(rows, fresh);
  }

  private rewrite(blocks: Iterable<{ first: number; count: number }>) {
    const seen = new Set<WebNode>();
    for (const { first, count } of blocks) for (let g = first; g < first + count; g++) {
      let node = this.at[DEEPEST]!.get(tileKey30(this.tile12X[g]!, this.tile12Y[g]!, this.tile12Z[g]!));
      for (; node && !seen.has(node); node = node.parent) {
        seen.add(node);
        node.closedMarks = node.openMarks = undefined;
        this.retire(node);
      }
    }
  }

  private readonly growing = new Set<{ first: number; count: number; growth?: Growth }>();

  settle(nowS: number) {
    const done = [...this.growing].filter(({ growth }) => growth!.bornS > 0 && nowS - growth!.bornS > GROW_S);
    for (const block of done) { block.growth = undefined; this.growing.delete(block); }
    if (done.length) this.rewrite(done);
  }

  growTile({ level, cell }: LatticeCell, from: GrowsFrom, bornS: number) {
    const blocks = (this.tiles.get(`${level}/${cell[0]}/${cell[1]}/${cell[2]}`) ?? []).map(d => this.blocks.get(d)!);
    for (const block of blocks) { block.growth = { from, bornS }; this.growing.add(block); }
    this.rewrite(blocks);
  }

  addTile(key: LatticeCell, came: FarEntries, growth?: Growth) {
    const deliveryIndex = this.deliveries++;
    const tile = `${key.level}/${key.cell[0]}/${key.cell[1]}/${key.cell[2]}`, rows = this.unheld(tile, came), n = rows.count;
    if (!n) return;
    const first = this.take(n);
    const block = { first, count: n, address: rows.address, tile, growth };
    this.blocks.set(deliveryIndex, block);
    if (growth) this.growing.add(block);
    const had = this.tiles.get(tile);
    if (had) had.push(deliveryIndex); else this.tiles.set(tile, [deliveryIndex]);
    const words = new DataView(rows.gpu);
    for (let i = 0; i < n; i++) {
      const at = first + i, gpuOff = i * ENTRY_BYTES;
      this.place(at, words.getInt32(gpuOff, true) + rows.offset[3 * i]!, words.getInt32(gpuOff + 4, true) + rows.offset[3 * i + 1]!,
        words.getInt32(gpuOff + 8, true) + rows.offset[3 * i + 2]!);
      this.haloMassSun[at] = rows.rank[i]!;
      this.lightSun[at] = Math.max(rows.light[8 * i + 4]!, 1);
      this.form[at] = (words.getUint16(gpuOff + 18, true) >> 4) & 15;
      this.delivery[at] = deliveryIndex;
      const addrOff = 7 * i, gLevel = rows.address[addrOff]!, hash = rows.name[2 * i]!;
      this.bin(at, lagrangian12(gLevel, rows.address[addrOff + 1]!, hash), lagrangian12(gLevel, rows.address[addrOff + 2]!, hash >>> 1),
        lagrangian12(gLevel, rows.address[addrOff + 3]!, hash >>> 2));
    }
    this.count += n;
  }

  /** Takes out all that came as this tile. Its galaxies' numbers are given to later ones. */
  dropTile(key: LatticeCell) {
    const tile = `${key.level}/${key.cell[0]}/${key.cell[1]}/${key.cell[2]}`, gone = this.tiles.get(tile);
    if (!gone) return;
    this.tiles.delete(tile);
    const out = new Set(gone), touched = new Set<number>();
    for (const d of gone) {
      const { first, count } = this.blocks.get(d)!;
      for (let g = first; g < first + count; g++) touched.add(tileKey30(this.tile12X[g]!, this.tile12Y[g]!, this.tile12Z[g]!));
    }
    for (const k of touched) {
      const leaf = this.leaves.get(k)!;
      leaf.members = leaf.members.filter(g => !out.has(this.delivery[g]!));
      if (!leaf.members.length) this.leaves.delete(k);
      this.dirty.set(k, leaf.cell);
    }
    for (const d of gone) {
      const block = this.blocks.get(d)!, { first, count } = block;
      this.growing.delete(block);
      this.blocks.delete(d);
      this.release(first, count);
      this.count -= count;
    }
  }

  /** Counts places from another whole cell, so that they stay exact far from where they were counted from before. */
  rebase(originCell: Vec3) {
    this.originCell = [...originCell];
    for (const { first, count } of this.blocks.values()) for (let g = first; g < first + count; g++)
      this.place(g, this.places[3 * g]!, this.places[3 * g + 1]!, this.places[3 * g + 2]!);
    for (const [k, leaf] of this.leaves) this.dirty.set(k, leaf.cell);
  }

  setPositions(positions: Float64Array, count: number, keys?: readonly string[]) {
    for (const [k, leaf] of this.leaves) this.dirty.set(k, leaf.cell);
    this.leaves.clear();
    this.blocks.clear();
    this.growing.clear();
    this.tiles.clear();
    this.spare = [];
    this.count = this.high = 0;
    this.deliveries = 1;
    if (!count) return;
    this.take(count);
    this.blocks.set(0, { first: 0, count, tile: '' });
    const scale = this.unitMpc, [ox, oy, oz] = this.originCell;
    for (let i = 0; i < count; i++) {
      const mx = positions[3 * i]! * scale;
      const my = positions[3 * i + 1]! * scale;
      const mz = positions[3 * i + 2]! * scale;
      this.place(i, mx + ox, my + oy, mz + oz);
      this.haloMassSun[i] = LEAST[0];
      this.lightSun[i] = LIGHT_TOP_SUN;
      this.form[i] = 0;
      this.delivery[i] = 0;
      const key = keys?.[i];
      const parts = key ? key.split('/') : undefined;
      const gLevel = parts && parts.length >= 4 ? Number(parts[0]) : NaN;
      if (Number.isInteger(gLevel) && gLevel >= COARSEST && gLevel <= DEEPEST)
        this.bin(i, lagrangian12(gLevel, Number(parts![1]), i), lagrangian12(gLevel, Number(parts![2]), i >>> 1), lagrangian12(gLevel, Number(parts![3]), i >>> 2));
      else this.bin(i, Math.floor(mx * 8), Math.floor(my * 8), Math.floor(mz * 8));
    }
    this.count = count;
  }

  cellOf(node: WebNode, resolved = false): WebCell {
    const existing = resolved ? node.openCell : node.closedCell;
    if (existing) return existing;
    const base = `${node.level}/${node.cell[0]}/${node.cell[1]}/${node.cell[2]}`, address = resolved ? base + '/all' : base;
    const own = { slot: 2 * node.index + (resolved ? 1 : 0), level: node.level, node, resolved };
    const item: WebCell = { ...own, address, marks: { ...own, address: address + '/marks' } };
    if (resolved) node.openCell = item;
    else node.closedCell = item;
    return item;
  }

  closedChildrenOf(node: WebNode): readonly WebCell[] {
    let list = node.closedChildren;
    if (!list) {
      list = new Array<WebCell>(node.children.length);
      for (let i = 0; i < node.children.length; i++) list[i] = this.cellOf(node.children[i]!, false);
      node.closedChildren = list;
    }
    return list;
  }

  nextVisibilityStamp() {
    if (this.stamp >= 0x7ffffff0) {
      this.visStamp.fill(0);
      this.stamp = 0;
    }
    return ++this.stamp;
  }

  private sentState(sent: Set<number>) {
    let state = this.sentSets.get(sent);
    const needed = 2 * this.indices;
    if (!state || state.mask.length < needed) {
      const mask = new Uint8Array(Math.max(2 * needed, 64));
      if (state) mask.set(state.mask);
      else for (const slot of sent) if (slot >= 0 && slot < mask.length) mask[slot] = 1;
      this.sentSets.set(sent, state = state ? { ...state, mask } : { mask, epoch: this.epoch, cursor: this.retired.length, marks: 0, drawn: 0 });
    }
    return state;
  }

  /** Which slots the page has, as they are now. */
  sentMaskFor(sent: Set<number>): Uint8Array {
    const state = this.sentState(sent);
    if (state.epoch !== this.epoch || sent.size === 0) {
      state.mask.fill(0);
      for (const slot of sent) if (slot < STANDS_SLOT) sent.delete(slot);
    } else for (let i = state.cursor; i < this.retired.length; i++) {
      sent.delete(this.retired[i]!);
      state.mask[this.retired[i]!] = 0;
    }
    state.epoch = this.epoch;
    state.cursor = this.retired.length;
    return state.mask;
  }

  /** Whether the page holds so many marks by now that it had better drop all and take those drawn. */
  crowded(sent: Set<number>) {
    const { marks, drawn } = this.sentState(sent);
    return marks > ANEW_MARKS && marks > 2 * drawn;
  }
  /** `anew`: the page has dropped what it had before these. `drawn`: marks of this picture. */
  noteSent(sent: Set<number>, marks: number, drawn: number, anew: boolean) {
    const state = this.sentState(sent);
    if (anew) { sent.clear(); state.mask.fill(0); state.marks = 0; }
    state.marks += marks;
    state.drawn = drawn;
  }

  private retire(node: WebNode) {
    this.retired.push(2 * node.index, 2 * node.index + 1);
  }

  ensureBuilt() {
    if (!this.dirty.size) return;
    let dirty = this.dirty;
    this.dirty = new Map();
    const made = new Set<WebNode>();
    for (let level = DEEPEST; level >= COARSEST; level--) {
      const above = new Map<number, Vec3>(), nodes = this.at[level]!;
      for (const [k, cell] of dirty) {
        const old = nodes.get(k);
        if (old) {
          this.retire(old);
          this.freeIndices.push(old.index);
          nodes.delete(k);
        }
        const node = level === DEEPEST ? this.buildLeaf(k) : this.buildParent(level, k, cell);
        if (node) { nodes.set(k, node); made.add(node); }
        if (level > COARSEST) {
          const up: Vec3 = [cell[0] >> 1, cell[1] >> 1, cell[2] >> 1];
          above.set(tileKey30(...up), up);
        }
      }
      dirty = above;
    }
    // A cell's marks come out of its parent's places, so those beside a changed one are written again.
    for (const node of made) for (const child of node.children) if (!made.has(child)) {
      child.closedMarks = child.openMarks = undefined;
      this.retire(child);
    }
    this.roots = [...this.at[COARSEST]!.values()].sort((a, b) => a.key - b.key);
    if (this.retired.length > 4 * this.indices + 1024) { this.retired = []; this.epoch++; }
    if (this.visStamp.length < this.indices) {
      this.visStamp = new Int32Array(2 * this.indices);
      this.visState = new Int8Array(2 * this.indices);
      this.stamp = 0;
    }
  }

  private heaviest(top: Int32Array, length: number, g: number) {
    const mass = this.haloMassSun[g]!;
    if (length === TOP_MASSIVE && !(mass > this.haloMassSun[top[length - 1]!]!)) return length;
    let pos = length < TOP_MASSIVE ? length++ : TOP_MASSIVE - 1;
    while (pos > 0 && mass > this.haloMassSun[top[pos - 1]!]!) {
      top[pos] = top[pos - 1]!;
      pos--;
    }
    top[pos] = g;
    return length;
  }

  private buildLeaf(k: number): WebNode | undefined {
    const leaf = this.leaves.get(k);
    if (!leaf) return;
    const { xMpc, yMpc, zMpc, lightSun, form, sub12, delivery } = this;
    let loX = Infinity, loY = Infinity, loZ = Infinity;
    let hiX = -Infinity, hiY = -Infinity, hiZ = -Infinity;
    let firstDel = Infinity, lastDel = -1;
    const topBuf = new Int32Array(TOP_MASSIVE);
    let topLen = 0;
    const moments = emptyMoments();
    const sub64 = leaf.members.length > DIRECT_LEAF_MAX ? Array.from({ length: 64 }, emptyMoments) : undefined;
    const octants = Array.from({ length: 8 }, emptyMoments);
    for (const g of leaf.members) {
      const x = xMpc[g]!, y = yMpc[g]!, z = zMpc[g]!;
      if (x < loX) loX = x; if (x > hiX) hiX = x;
      if (y < loY) loY = y; if (y > hiY) hiY = y;
      if (z < loZ) loZ = z; if (z > hiZ) hiZ = z;
      const del = delivery[g]!;
      if (del < firstDel) firstDel = del;
      if (del > lastDel) lastDel = del;
      const light = lightSun[g]!, f = form[g]!;
      addGalaxyMoment(moments, x, y, z, light, f);
      const s64 = sub12[g]!;
      if (sub64) addGalaxyMoment(sub64[s64]!, x, y, z, light, f);
      const oct = (((s64 >> 5) & 1) << 2) | (((s64 >> 3) & 1) << 1) | ((s64 >> 1) & 1);
      addGalaxyMoment(octants[oct]!, x, y, z, light, f);
      topLen = this.heaviest(topBuf, topLen, g);
    }
    const node = this.node(DEEPEST, k, leaf.cell, [loX, loY, loZ], [hiX, hiY, hiZ], firstDel, lastDel, moments, [], topBuf.slice(0, topLen));
    node.own = leaf.members;
    node.octants = octants;
    node.sub64 = sub64;
    return this.withError(node);
  }

  private buildParent(level: number, k: number, cell: Vec3): WebNode | undefined {
    const children: WebNode[] = [], below = this.at[level + 1]!;
    for (let o = 0; o < 8; o++) {
      const child = below.get(tileKey30(2 * cell[0] + (o & 1), 2 * cell[1] + ((o >> 1) & 1), 2 * cell[2] + ((o >> 2) & 1)));
      if (child) children.push(child);
    }
    if (!children.length) return;
    children.sort((a, b) => a.key - b.key);
    let loX = Infinity, loY = Infinity, loZ = Infinity;
    let hiX = -Infinity, hiY = -Infinity, hiZ = -Infinity;
    let firstDel = Infinity, lastDel = -1;
    const moments = emptyMoments();
    const topBuf = new Int32Array(TOP_MASSIVE);
    let topLen = 0;
    for (const c of children) {
      if (c.loX < loX) loX = c.loX; if (c.hiX > hiX) hiX = c.hiX;
      if (c.loY < loY) loY = c.loY; if (c.hiY > hiY) hiY = c.hiY;
      if (c.loZ < loZ) loZ = c.loZ; if (c.hiZ > hiZ) hiZ = c.hiZ;
      if (c.firstDelivery < firstDel) firstDel = c.firstDelivery;
      if (c.lastDelivery > lastDel) lastDel = c.lastDelivery;
      addMoments(moments, c.moments);
      for (let j = 0; j < c.top.length; j++) topLen = this.heaviest(topBuf, topLen, c.top[j]!);
    }
    const node = this.node(level, k, cell, [loX, loY, loZ], [hiX, hiY, hiZ], firstDel, lastDel, moments, children, topBuf.slice(0, topLen));
    for (const c of children) c.parent = node;
    return this.withError(node);
  }

  private node(level: number, key: number, cell: Vec3, lo: Vec3, hi: Vec3, firstDelivery: number, lastDelivery: number,
    moments: Moments, children: WebNode[], top: Int32Array): WebNode {
    const [loX, loY, loZ] = lo, [hiX, hiY, hiZ] = hi;
    const halfX = 0.5 * (hiX - loX), halfY = 0.5 * (hiY - loY), halfZ = 0.5 * (hiZ - loZ);
    const radiusMpc = Math.hypot(halfX, halfY, halfZ);
    return {
      index: this.freeIndices.pop() ?? this.indices++, level, cell: [...cell], key,
      loX, loY, loZ, hiX, hiY, hiZ, midX: 0.5 * (loX + hiX), midY: 0.5 * (loY + hiY), midZ: 0.5 * (loZ + hiZ), halfX, halfY, halfZ,
      radiusMpc, radiusM: mpcToMetres(radiusMpc), errorMpc: 0, errorM: 0,
      firstDelivery, lastDelivery, moments, children, top,
    };
  }

  private withError(node: WebNode) {
    node.errorMpc = this.computeErrorMpc(node);
    node.errorM = mpcToMetres(node.errorMpc);
    return node;
  }

  private subMomentsOf(node: WebNode): readonly (Moments | undefined)[] {
    if (node.level === DEEPEST) return node.sub64 ?? [];
    const grid = new Array<Moments | undefined>(64);
    const baseX = node.cell[0] * 4, baseY = node.cell[1] * 4, baseZ = node.cell[2] * 4;
    if (node.level === DEEPEST - 1) {
      for (const child of node.children) {
        const ox = (child.cell[0] * 2) - baseX, oy = (child.cell[1] * 2) - baseY, oz = (child.cell[2] * 2) - baseZ;
        const octs = child.octants!;
        for (let o = 0; o < 8; o++) {
          const m = octs[o]!;
          if (!m.count) continue;
          const idx = ((ox + ((o >> 2) & 1)) << 4) | ((oy + ((o >> 1) & 1)) << 2) | (oz + (o & 1));
          grid[idx] = m;
        }
      }
      return grid;
    }
    for (const child of node.children) {
      for (const grand of child.children) {
        if (!grand.moments.count) continue;
        const idx = ((grand.cell[0] - baseX) << 4) | ((grand.cell[1] - baseY) << 2) | (grand.cell[2] - baseZ);
        grid[idx] = grand.moments;
      }
    }
    return grid;
  }

  subIndexIn(node: WebNode, g: number): number {
    if (node.level === DEEPEST) return this.sub12[g]!;
    const shift = DEEPEST - 2 - node.level;
    const tx12 = this.tile12X[g]!, ty12 = this.tile12Y[g]!, tz12 = this.tile12Z[g]!;
    if (node.level === DEEPEST - 1) {
      const s64 = this.sub12[g]!;
      const sx = ((tx12 & 1) << 1) | ((s64 >> 5) & 1);
      const sy = ((ty12 & 1) << 1) | ((s64 >> 3) & 1);
      const sz = ((tz12 & 1) << 1) | ((s64 >> 1) & 1);
      return (sx << 4) | (sy << 2) | sz;
    }
    const sx = (tx12 >> shift) & 3;
    const sy = (ty12 >> shift) & 3;
    const sz = (tz12 >> shift) & 3;
    return (sx << 4) | (sy << 2) | sz;
  }

  private computeErrorMpc(node: WebNode): number {
    if (node.moments.count <= DIRECT_LEAF_MAX) return 0;
    const grid = this.subMomentsOf(node);
    const subTop = new Map<number, { count: number; light: number; lx: number; ly: number; lz: number; lSq: number }>();
    for (let i = 0; i < node.top.length; i++) {
      const g = node.top[i]!, s = this.subIndexIn(node, g);
      const x = this.xMpc[g]!, y = this.yMpc[g]!, z = this.zMpc[g]!;
      const w = this.lightSun[g]! > 0 ? this.lightSun[g]! : 1;
      let acc = subTop.get(s);
      if (!acc) subTop.set(s, acc = { count: 0, light: 0, lx: 0, ly: 0, lz: 0, lSq: 0 });
      acc.count++;
      acc.light += w;
      acc.lx += w * x; acc.ly += w * y; acc.lz += w * z;
      acc.lSq += w * (x * x + y * y + z * z);
    }
    let weightedSpread = 0;
    for (let s = 0; s < 64; s++) {
      const m = grid[s];
      if (!m || !m.count) continue;
      const sub = subTop.get(s);
      const restCount = m.count - (sub?.count ?? 0);
      if (restCount <= 1) continue;
      const restLight = Math.max(0, m.light - (sub?.light ?? 0));
      if (!(restLight > 0)) continue;
      const mx = (m.lx - (sub?.lx ?? 0)) / restLight;
      const my = (m.ly - (sub?.ly ?? 0)) / restLight;
      const mz = (m.lz - (sub?.lz ?? 0)) / restLight;
      const meanSq = (m.lSq - (sub?.lSq ?? 0)) / restLight;
      const variance1D = Math.max(0, (meanSq - (mx * mx + my * my + mz * mz)) / 3);
      weightedSpread += restLight * Math.sqrt(variance1D);
    }
    return node.moments.light > 0 ? weightedSpread / node.moments.light : 0;
  }

  private ensureParentPlaces(node: WebNode) {
    const { parent } = node;
    if (!parent || parent.moments.count <= DIRECT_LEAF_MAX) return;
    if (!parent.subPlaces) this.buildClosedMarks(parent, 0);
  }

  private parentOriginForGalaxy(node: WebNode, g: number, resolved: boolean): [number, number, number, number] {
    if (resolved) {
      if (!node.subPlaces) this.buildClosedMarks(node, 0);
      if (node.topSet?.has(g)) return [this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, 0];
      const s = this.sub12[g]!, places = node.subPlaces!;
      if (places && places[4 * s + 3]! > 0) {
        return [places[4 * s]!, places[4 * s + 1]!, places[4 * s + 2]!, mpcToMetres(node.errorMpc)];
      }
      return [this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, 0];
    }
    const { parent } = node;
    if (!parent || parent.moments.count <= DIRECT_LEAF_MAX) return [this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, 0];
    this.ensureParentPlaces(node);
    if (parent.topSet?.has(g)) return [this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, 0];
    const ps = this.subIndexIn(parent, g), places = parent.subPlaces;
    if (places && places[4 * ps + 3]! > 0) {
      return [places[4 * ps]!, places[4 * ps + 1]!, places[4 * ps + 2]!, mpcToMetres(parent.errorMpc)];
    }
    return [this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, 0];
  }

  private parentOriginForSub(node: WebNode, subIdx: number, ownMpc: Vec3): [number, number, number, number] {
    const { parent } = node;
    if (!parent || parent.moments.count <= DIRECT_LEAF_MAX) return [ownMpc[0], ownMpc[1], ownMpc[2], 0];
    this.ensureParentPlaces(node);
    const childOctX = (node.cell[0] & 1) * 2 + (((subIdx >> 4) & 3) >> 1);
    const childOctY = (node.cell[1] & 1) * 2 + (((subIdx >> 2) & 3) >> 1);
    const childOctZ = (node.cell[2] & 1) * 2 + ((subIdx & 3) >> 1);
    const ps = (childOctX << 4) | (childOctY << 2) | childOctZ;
    const places = parent.subPlaces;
    if (places && places[4 * ps + 3]! > 0) {
      return [places[4 * ps]!, places[4 * ps + 1]!, places[4 * ps + 2]!, mpcToMetres(parent.errorMpc)];
    }
    return [ownMpc[0], ownMpc[1], ownMpc[2], 0];
  }

  private writeMark(
    floats: Float32Array, words: Uint32Array, at: number, spaceIndex: number,
    xMpc: number, yMpc: number, zMpc: number, colour: number, sizePx: number, leastPx: number,
    shape: number, lightSun: number, parentX: number, parentY: number, parentZ: number, parentErrorM: number,
  ) {
    const scale = 1 / this.unitMpc, light = this.style === 'neighbours' ? 0 : lightBits(lightSun);
    const x = xMpc * scale, y = yMpc * scale, z = zMpc * scale;
    const hx = Math.fround(x), hy = Math.fround(y), hz = Math.fround(z);
    floats[at] = hx; floats[at + 1] = hy; floats[at + 2] = hz;
    words[at + 3] = colour >>> 0;
    if (parentErrorM > 0 && (parentX !== xMpc || parentY !== yMpc || parentZ !== zMpc)) {
      floats[at + 4] = Math.fround(parentX * scale - hx);
      floats[at + 5] = Math.fround(parentY * scale - hy);
      floats[at + 6] = Math.fround(parentZ * scale - hz);
      words[at + 7] = spaceIndex;
      floats[at + 8] = sizePx;
      floats[at + 9] = leastPx;
      words[at + 10] = (shape | light | EMERGE_SHAPE_BIT) >>> 0;
      floats[at + 11] = parentErrorM;
    } else {
      floats[at + 4] = Math.fround(x - hx);
      floats[at + 5] = Math.fround(y - hy);
      floats[at + 6] = Math.fround(z - hz);
      words[at + 7] = spaceIndex;
      floats[at + 8] = sizePx;
      floats[at + 9] = leastPx;
      words[at + 10] = (shape | light) >>> 0;
      floats[at + 11] = 0;
    }
  }

  private writeGrowth(floats: Float32Array, words: Uint32Array, at: number, g: number) {
    if (!this.growing.size) return;
    const { first, address, growth } = this.blocks.get(this.delivery[g]!)!;
    const from = growth && address && growth.from(address.subarray(7 * (g - first), 7 * (g - first) + 7));
    if (!from) return;
    growFrom(floats, words, at, from.map((x, a) => (x - this.originCell[a]!) / this.unitMpc) as Vec3, growth!.bornS);
  }

  private singleGalaxyStyle(g: number): [number, number, number, number] {
    if (this.style === 'neighbours') return [0xff84d6ff, 4, 2, Shape.diamond];
    const strength = haloStrength(this.haloMassSun[g]!);
    const px = 1 + 1.2 * strength;
    return [packFormColour(this.form[g]!, strength), px, px, Shape.square];
  }

  private membersOf(node: WebNode): number[] {
    const indices: number[] = [], stack: WebNode[] = [node];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur.level === DEEPEST) for (const g of cur.own!) indices.push(g);
      else for (const c of cur.children) stack.push(c);
    }
    return indices;
  }

  private buildDirectMarks(node: WebNode, spaceIndex: number, resolved: boolean): BuiltMarks {
    const indices = this.membersOf(node);
    const markCount = indices.length;
    const words = new Uint32Array(markCount * MARK_STRIDE);
    const floats = new Float32Array(words.buffer);
    const counts = new Uint32Array(markCount).fill(1);
    let summedLightSun = 0;
    for (let i = 0; i < markCount; i++) {
      const g = indices[i]!;
      summedLightSun += this.lightSun[g]!;
      const [colour, sizePx, leastPx, shape] = this.singleGalaxyStyle(g);
      const [px, py, pz, pErr] = this.parentOriginForGalaxy(node, g, resolved);
      this.writeMark(floats, words, i * MARK_STRIDE, spaceIndex,
        this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, colour, sizePx, leastPx, shape, this.lightSun[g]!, px, py, pz, pErr);
      this.writeGrowth(floats, words, i * MARK_STRIDE, g);
    }
    return { words, markCount, standsFor: markCount, summedLightSun, counts, summaries: [], spaceIndex };
  }

  private buildClosedMarks(node: WebNode, spaceIndex: number): BuiltMarks {
    if (node.moments.count <= DIRECT_LEAF_MAX) {
      return node.closedMarks = this.buildDirectMarks(node, spaceIndex, false);
    }
    const topSet = node.topSet ??= new Set<number>(node.top);
    const grid = this.subMomentsOf(node);
    const subTop = new Map<number, Moments>();
    for (let i = 0; i < node.top.length; i++) {
      const g = node.top[i]!, s = this.subIndexIn(node, g);
      let acc = subTop.get(s);
      if (!acc) subTop.set(s, acc = emptyMoments());
      addGalaxyMoment(acc, this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, this.lightSun[g]!, this.form[g]!);
    }

    const subPlaces = new Float64Array(64 * 4);
    const summaries: SummaryMark[] = [];
    const restForms = new Float64Array(KIND_COUNT);

    for (let s = 0; s < 64; s++) {
      const m = grid[s];
      if (!m || !m.count) continue;
      const sub = subTop.get(s);
      const restCount = m.count - (sub?.count ?? 0);
      if (restCount <= 0) continue;
      const restLight = Math.max(1e-9, m.light - (sub?.light ?? 0));
      const mx = (m.lx - (sub?.lx ?? 0)) / restLight;
      const my = (m.ly - (sub?.ly ?? 0)) / restLight;
      const mz = (m.lz - (sub?.lz ?? 0)) / restLight;
      const meanSq = (m.lSq - (sub?.lSq ?? 0)) / restLight;
      const spreadMpc = restCount > 1 ? Math.sqrt(Math.max(0, (meanSq - (mx * mx + my * my + mz * mz)) / 3)) : 0;
      let formSum = 0;
      for (let f = 0; f < KIND_COUNT; f++) {
        const v = Math.max(0, m.forms[f]! - (sub?.forms[f] ?? 0));
        restForms[f] = v;
        formSum += v;
      }
      const strength = lightStrength(restLight);
      const colour = this.style === 'neighbours' ? 0xff84d6ff : mixFormColour(restForms, formSum, strength);
      // source: flight-marks.ts single-mark range [1..2.2 px], growing gently by log count up to 3.2 px without solid blocks
      const sizePx = this.style === 'neighbours' ? 4 : Math.min(3.2, 1 + 1.2 * strength + 0.18 * Math.log2(restCount));
      subPlaces[4 * s] = mx;
      subPlaces[4 * s + 1] = my;
      subPlaces[4 * s + 2] = mz;
      subPlaces[4 * s + 3] = restCount;
      summaries.push({
        subIdx: s, count: restCount, middleMpc: [mx, my, mz], spreadMpc,
        summedLightSun: restLight, colour, sizePx,
      });
    }
    node.subPlaces = subPlaces;

    const markCount = node.top.length + summaries.length;
    const words = new Uint32Array(markCount * MARK_STRIDE);
    const floats = new Float32Array(words.buffer);
    const counts = new Uint32Array(markCount);
    let standsFor = 0, summedLightSun = 0, idx = 0;

    for (let i = 0; i < node.top.length; i++, idx++) {
      const g = node.top[i]!;
      counts[idx] = 1;
      standsFor += 1;
      summedLightSun += this.lightSun[g]!;
      const [colour, sizePx, leastPx, shape] = this.singleGalaxyStyle(g);
      const [px, py, pz, pErr] = this.parentOriginForGalaxy(node, g, false);
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, colour, sizePx, leastPx, shape, this.lightSun[g]!, px, py, pz, pErr);
      this.writeGrowth(floats, words, idx * MARK_STRIDE, g);
    }

    const shape = this.style === 'neighbours' ? Shape.diamond : Shape.square;
    for (const s of summaries) {
      counts[idx] = s.count;
      standsFor += s.count;
      summedLightSun += s.summedLightSun;
      const leastPx = this.style === 'neighbours' ? 2 : s.sizePx;
      const [px, py, pz, pErr] = this.parentOriginForSub(node, s.subIdx, s.middleMpc);
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        s.middleMpc[0], s.middleMpc[1], s.middleMpc[2], s.colour, s.sizePx, leastPx, shape, s.summedLightSun, px, py, pz, pErr);
      idx++;
    }
    void topSet;
    return node.closedMarks = { words, markCount, standsFor, summedLightSun, counts, summaries, spaceIndex };
  }

  /** Level, cell, slot, satellite and satellite of that of a galaxy by its number; none where only places came. */
  addressOf(number: number): Int32Array | undefined {
    const block = this.blocks.get(this.delivery[number]!);
    return block?.address?.subarray(7 * (number - block.first), 7 * (number - block.first) + 7);
  }
  /** Whether each galaxy of a cell has its own mark, and so may open. */
  drawsEach({ node, resolved }: WebCell) { return resolved || node.errorMpc === 0; }
  /** The numbers of its galaxies, in the order of its marks. */
  galaxiesOf(cell: WebCell): Int32Array {
    const { node } = cell;
    return node.members ??= Int32Array.from(this.membersOf(node));
  }
  marksFor(cell: WebCell, spaceIndex: number): BuiltMarks {
    const { node, resolved } = cell;
    let built = resolved ? node.openMarks : node.closedMarks;
    if (!built) {
      built = resolved ? (node.openMarks = this.buildDirectMarks(node, spaceIndex, true))
        : this.buildClosedMarks(node, spaceIndex);
    } else if (built.spaceIndex !== spaceIndex) {
      const { words } = built;
      for (let i = 7; i < words.length; i += MARK_STRIDE) words[i] = spaceIndex;
      built.spaceIndex = spaceIndex;
    }
    return built;
  }

  drawnSample(chosen: readonly WebCell[], eyeMpc: Vec3, focalPx: number) {
    let totalMarks = 0;
    for (const cell of chosen) totalMarks += this.marksFor(cell, 0).markCount;
    const pointsMpc = new Float64Array(3 * totalMarks);
    const weights = new Uint32Array(totalMarks);
    let totalGalaxies = 0, totalLight = 0, cursor = 0;
    const [ox, oy, oz] = this.originCell;
    const scaleMpc = this.unitMpc;
    for (const cell of chosen) {
      const built = this.marksFor(cell, 0);
      totalLight += built.summedLightSun;
      const floats = new Float32Array(built.words.buffer, built.words.byteOffset, built.words.length);
      const { words, counts, markCount } = built;
      for (let i = 0; i < markCount; i++, cursor++) {
        const at = i * MARK_STRIDE;
        let x = floats[at]!, y = floats[at + 1]!, z = floats[at + 2]!;
        if ((words[at + 10]! & EMERGE_SHAPE_BIT) !== 0) {
          const dxMpc = x * scaleMpc - eyeMpc[0], dyMpc = y * scaleMpc - eyeMpc[1], dzMpc = z * scaleMpc - eyeMpc[2];
          const distM = Math.max(1e-3, mpcToMetres(Math.hypot(dxMpc, dyMpc, dzMpc)));
          const emerge = Math.max(0, Math.min(1, floats[at + 11]! * focalPx / distM - 1));
          const stay = 1 - emerge;
          x += stay * floats[at + 4]!;
          y += stay * floats[at + 5]!;
          z += stay * floats[at + 6]!;
        } else {
          x += floats[at + 4]!;
          y += floats[at + 5]!;
          z += floats[at + 6]!;
        }
        pointsMpc[3 * cursor] = ox + x * scaleMpc;
        pointsMpc[3 * cursor + 1] = oy + y * scaleMpc;
        pointsMpc[3 * cursor + 2] = oz + z * scaleMpc;
        const w = counts[i]!;
        weights[cursor] = w;
        totalGalaxies += w;
      }
    }
    return { pointsMpc, weights, totalMarks, totalGalaxies, totalLight };
  }
}
