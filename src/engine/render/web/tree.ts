import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { type MomentCell, type Moments, subMomentsOf, emptyMoments, addGalaxyMoment, addMoments } from '../../simulate/web/moments';
import { DEEPEST } from '../../../universe/catalogue/hosts';
import { COARSEST } from '../../../universe/address/field';
import { CellMarks, DIRECT_LEAF_MAX, MARK_STRIDE, membersOf, type BuiltMarks } from './cell-marks';
import { starsWithinM } from '../level/galaxies';
import type { Cell } from '../level/world';
import type { WebView } from '../level/web';
import { WebEntries, mpcToMetres, tileKey30 } from '../../simulate/web/entries';

// source: 16 brightest real members kept at their exact places per cell (slot 0 holds heaviest halo for opensM); cells of <= 24 draw directly
const TOP_SHOWN = 16;
export const STANDS_SLOT = 2 ** 30;

export interface WebNode extends MomentCell {
  readonly index: number;
  readonly key: number;
  loX: number; loY: number; loZ: number;
  hiX: number; hiY: number; hiZ: number;
  midX: number; midY: number; midZ: number;
  halfX: number; halfY: number; halfZ: number;
  reachMpc: number;
  radiusMpc: number;
  radiusM: number;
  errorMpc: number;
  errorM: number;
  firstDelivery: number;
  lastDelivery: number;
  top: Int32Array;
  own?: number[];
  parent?: WebNode;
  closedMarks?: BuiltMarks;
  openMarks?: BuiltMarks;
  closedCell?: WebCell;
  openCell?: WebCell;
  closedChildren?: WebCell[];
  topSet?: Set<number>;
  members?: Int32Array;
}

export interface WebCell extends Cell {
  readonly address: string;
  readonly slot: number;
  readonly level: number;
  readonly node: WebNode;
  readonly resolved: boolean;
  readonly marks?: WebCell;
}

export interface KeptCut {
  readonly built: number;
  readonly originCell: Vec3;
  readonly maxDelivery: number;
  readonly focalPx: number;
  readonly view: WebView;
  readonly nearestMpc: number;
  readonly cells: readonly WebCell[];
}

const ANEW_MARKS = 4_000_000;

interface Sent { mask: Uint8Array; epoch: number; cursor: number; marks: number; drawn: number; rows: Map<number, Uint32Array> }

export class WebTree extends WebEntries<WebNode> {
  private readonly marks = new CellMarks(this);
  private epoch = 0;
  built = 0;
  kept?: KeptCut;
  visStamp = new Int32Array(0);
  visState = new Int8Array(0);
  private stamp = 0;
  private readonly sentSets = new WeakMap<Set<number>, Sent>();

  private retire(node: WebNode) {
    this.retired.push(2 * node.index, 2 * node.index + 1);
  }

  protected invalidate(node: WebNode) {
    node.closedMarks = node.openMarks = undefined;
    this.retire(node);
  }

  cellOf(node: WebNode, resolved = false): WebCell {
    const existing = resolved ? node.openCell : node.closedCell;
    if (existing) return existing;
    const base = `${node.level}/${node.cell[0]}/${node.cell[1]}/${node.cell[2]}`, address = resolved ? base + '/all' : base;
    const own = { slot: 2 * node.index + (resolved ? 1 : 0), level: node.level, node, resolved };
    const item: WebCell = { ...own, address, marks: { ...own, address: address + '/marks', standIn: true } };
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
      this.sentSets.set(sent, state = state ? { ...state, mask } : { mask, epoch: this.epoch, cursor: this.retired.length, marks: 0, drawn: 0, rows: new Map() });
    }
    return state;
  }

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

  reuseRows(sent: Set<number>, slot: number, words: Uint32Array) {
    const state = this.sentState(sent), before = state.rows.get(slot);
    if (!before || before.length !== words.length || before !== words && !words.every((value, i) => before[i] === value)) return false;
    state.mask[slot] = 1;
    sent.add(slot);
    return true;
  }

  noteRows(sent: Set<number>, slot: number, words: Uint32Array) {
    this.sentState(sent).rows.set(slot, words);
  }

  crowded(sent: Set<number>) {
    const { marks, drawn } = this.sentState(sent);
    return marks > ANEW_MARKS && marks > 2 * drawn;
  }
  noteSent(sent: Set<number>, marks: number, drawn: number, anew: boolean) {
    const state = this.sentState(sent);
    if (anew) { sent.clear(); state.mask.fill(0); state.rows.clear(); state.marks = 0; }
    state.marks += marks;
    state.drawn = drawn;
  }

  ensureBuilt() {
    if (!this.dirty.size) return;
    this.built++;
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
    for (const node of made) for (const child of node.children) if (!made.has(child)) this.invalidate(child);
    this.roots = [...this.at[COARSEST]!.values()].sort((a, b) => a.key - b.key);
    if (this.retired.length > 4 * this.indices + 1024) { this.retired = []; this.epoch++; }
    if (this.visStamp.length < this.indices) {
      this.visStamp = new Int32Array(2 * this.indices);
      this.visState = new Int8Array(2 * this.indices);
      this.stamp = 0;
    }
  }

  private brighter(a: number, b: number) {
    const la = this.lightSun[a]!, lb = this.lightSun[b]!;
    return la !== lb ? la > lb : this.haloMassSun[a]! > this.haloMassSun[b]!;
  }

  private keepBrightest(top: Int32Array, length: number, g: number) {
    for (let i = 0; i < length; i++) if (top[i] === g) return length;
    if (length === TOP_SHOWN && !this.brighter(g, top[length - 1]!)) return length;
    let pos = length < TOP_SHOWN ? length++ : TOP_SHOWN - 1;
    while (pos > 0 && this.brighter(g, top[pos - 1]!)) {
      top[pos] = top[pos - 1]!;
      pos--;
    }
    top[pos] = g;
    return length;
  }

  private finalizeTop(topBuf: Int32Array, topLen: number, heaviestHalo: number): Int32Array {
    if (heaviestHalo < 0 || !topLen) return topBuf.slice(0, topLen);
    let idx = -1;
    for (let i = 0; i < topLen; i++) if (topBuf[i] === heaviestHalo) { idx = i; break; }
    if (idx < 0) {
      const len = Math.min(TOP_SHOWN, topLen + 1);
      const out = new Int32Array(len);
      out[0] = heaviestHalo;
      out.set(topBuf.subarray(0, len - 1), 1);
      return out;
    }
    if (idx > 0) {
      for (let i = idx; i > 0; i--) topBuf[i] = topBuf[i - 1]!;
      topBuf[0] = heaviestHalo;
    }
    return topBuf.slice(0, topLen);
  }

  private buildLeaf(k: number): WebNode | undefined {
    const leaf = this.leaves.get(k);
    if (!leaf) return;
    const { xMpc, yMpc, zMpc, lightSun, form, sub12, delivery, haloMassSun } = this;
    let loX = Infinity, loY = Infinity, loZ = Infinity;
    let hiX = -Infinity, hiY = -Infinity, hiZ = -Infinity;
    let firstDel = Infinity, lastDel = -1;
    const topBuf = new Int32Array(TOP_SHOWN);
    let topLen = 0, heaviestHalo = -1, maxHalo = -1;
    const moments = emptyMoments();
    const sub64 = leaf.members.length > DIRECT_LEAF_MAX ? new Array<Moments | undefined>(64) : undefined;
    const octants = new Array<Moments | undefined>(8);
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
      if (sub64) addGalaxyMoment(sub64[s64] ??= emptyMoments(), x, y, z, light, f);
      const oct = (((s64 >> 5) & 1) << 2) | (((s64 >> 3) & 1) << 1) | ((s64 >> 1) & 1);
      addGalaxyMoment(octants[oct] ??= emptyMoments(), x, y, z, light, f);
      if (haloMassSun[g]! > maxHalo) { maxHalo = haloMassSun[g]!; heaviestHalo = g; }
      topLen = this.keepBrightest(topBuf, topLen, g);
    }
    const top = this.finalizeTop(topBuf, topLen, heaviestHalo);
    const node = this.node(DEEPEST, k, leaf.cell, [loX, loY, loZ], [hiX, hiY, hiZ], firstDel, lastDel, moments, [], top);
    node.reachMpc = leaf.members.reduce((most, g) => Math.max(most, starsWithinM(this.haloMassSun[g]!)), 0) / mpcToMetres(1);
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
    const topBuf = new Int32Array(TOP_SHOWN);
    let topLen = 0, heaviestHalo = -1, maxHalo = -1;
    for (const c of children) {
      if (c.loX < loX) loX = c.loX; if (c.hiX > hiX) hiX = c.hiX;
      if (c.loY < loY) loY = c.loY; if (c.hiY > hiY) hiY = c.hiY;
      if (c.loZ < loZ) loZ = c.loZ; if (c.hiZ > hiZ) hiZ = c.hiZ;
      if (c.firstDelivery < firstDel) firstDel = c.firstDelivery;
      if (c.lastDelivery > lastDel) lastDel = c.lastDelivery;
      addMoments(moments, c.moments);
      if (c.top.length && this.haloMassSun[c.top[0]!]! > maxHalo) {
        maxHalo = this.haloMassSun[c.top[0]!]!;
        heaviestHalo = c.top[0]!;
      }
      for (let j = 0; j < c.top.length; j++) topLen = this.keepBrightest(topBuf, topLen, c.top[j]!);
    }
    const top = this.finalizeTop(topBuf, topLen, heaviestHalo);
    const node = this.node(level, k, cell, [loX, loY, loZ], [hiX, hiY, hiZ], firstDel, lastDel, moments, children, top);
    for (const c of children) {
      c.parent = node;
      node.reachMpc = Math.max(node.reachMpc, c.reachMpc);
    }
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
      reachMpc: 0, radiusMpc, radiusM: mpcToMetres(radiusMpc), errorMpc: 0, errorM: 0,
      firstDelivery, lastDelivery, moments, children, top,
    };
  }

  private withError(node: WebNode) {
    node.errorMpc = this.computeErrorMpc(node);
    node.errorM = mpcToMetres(node.errorMpc);
    return node;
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
    const grid = subMomentsOf(node);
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

  drawsEach({ node, resolved }: WebCell) { return resolved || node.errorMpc === 0; }
  galaxiesOf(cell: WebCell): Int32Array {
    const { node } = cell;
    return node.members ??= Int32Array.from(membersOf(node));
  }
  lightIn(cell: WebCell) { return this.marks.lightIn(cell.node); }
  marksFor(cell: WebCell, spaceIndex: number): BuiltMarks {
    const { node, resolved } = cell;
    let built = resolved ? node.openMarks : node.closedMarks;
    if (!built) {
      built = resolved ? (node.openMarks = this.marks.buildDirectMarks(node, spaceIndex))
        : this.marks.buildClosedMarks(node, spaceIndex);
    } else if (built.spaceIndex !== spaceIndex) {
      const words = built.words.slice();
      for (let i = 7; i < words.length; i += MARK_STRIDE) words[i] = spaceIndex;
      built = { ...built, words, spaceIndex };
      if (resolved) node.openMarks = built; else node.closedMarks = built;
    }
    return built;
  }

  drawnSample(chosen: readonly WebCell[], _eyeMpc: Vec3, _focalPx: number) {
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
      const { counts, markCount } = built;
      for (let i = 0; i < markCount; i++, cursor++) {
        const at = i * MARK_STRIDE;
        const x = floats[at]! + floats[at + 4]!;
        const y = floats[at + 1]! + floats[at + 5]!;
        const z = floats[at + 2]! + floats[at + 6]!;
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
