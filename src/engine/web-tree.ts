import { PC_PER_KM, UNIVERSE_CELL_PC, type Vec3 } from '../core/frames';
import { COARSEST } from '../universe/field';
import { DEEPEST, LEAST } from '../universe/hosts';
import { ENTRY_BYTES, type FarEntries, type LatticeCell } from '../universe/interface';
import { FINEST } from '../universe/web';
import { levelColour } from './flat-cells';
import { Shape } from './flat-scene';

const KIND_COUNT = 9;
const MARK_STRIDE = 12;
// source: 16 most massive haloes kept individually per cell; cells of <= 24 galaxies draw directly without 64-subcell summaries
const TOP_MASSIVE = 16;
const DIRECT_LEAF_MAX = 24;
// source: flat.wgsl Mark.shape bit 3 (8u) flags emerging web marks; bits 0..2 hold Shape
export const EMERGE_SHAPE_BIT = 8;

const FORM_COLOURS = Array.from({ length: KIND_COUNT }, (_, i) => levelColour(i, 0, KIND_COUNT - 1));
// source: flight-marks.ts minimum light and logarithmic halo-mass floor/ceiling from universe/hosts.ts
const DIMMEST = 0.12;
// source: universe/census/galaxy.ts r-band luminosity at LEAST[2] (4e9 Msun) and LEAST[0] (3e11 Msun)
const LIGHT_FLOOR_SUN = 1e7;
const LIGHT_TOP_SUN = 4e9;

const pcToMetres = (lengthPc: number) => lengthPc * 1000 / PC_PER_KM;
export const mpcToMetres = (lengthMpc: number) => pcToMetres(lengthMpc * UNIVERSE_CELL_PC);

function haloStrength(haloMassSun: number) {
  return Math.min(1, Math.log1p(haloMassSun / LEAST[2]) / Math.log1p(LEAST[0] / LEAST[2]));
}

function lightStrength(lightSun: number) {
  return Math.min(1, Math.log1p(lightSun / LIGHT_FLOOR_SUN) / Math.log1p(LIGHT_TOP_SUN / LIGHT_FLOOR_SUN));
}

function packFormColour(form: number, strength: number) {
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
  start: number;
  end: number;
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

const tileKey30 = (tx: number, ty: number, tz: number) =>
  (tx + 512) + ((ty + 512) << 10) + ((tz + 512) << 20);

function lagrangian12(gLevel: number, addr: number, tieBit = 0) {
  const shift = DEEPEST - gLevel;
  // source: peaks.ts:62 centres peak cells [6..9] on addr * h; hosts.ts:239,244 shifts law cells [10..12] by +0.5 Mpc (+4 eighth-Mpc)
  if (gLevel <= FINEST) return (addr << shift) - (tieBit & 1);
  return (addr << shift) + (shift > 0 ? 1 << (shift - 1) : 0) - 4;
}

type WebStyle = 'web' | 'neighbours';

export class WebTree {
  readonly originCell: Vec3;
  readonly unitMpc: number;
  readonly style: WebStyle;
  private capacity = 0;
  count = 0;
  deliveries = 0;
  xMpc = new Float32Array(0);
  yMpc = new Float32Array(0);
  zMpc = new Float32Array(0);
  haloMassSun = new Float32Array(0);
  lightSun = new Float32Array(0);
  form = new Uint8Array(0);
  tile12X = new Int16Array(0);
  tile12Y = new Int16Array(0);
  tile12Z = new Int16Array(0);
  sub12 = new Uint8Array(0);
  delivery = new Int32Array(0);
  /** Of each tile that came: the number of its first galaxy, and their addresses, 7 numbers each (universe/interface.ts FarEntries). */
  private readonly tiles: { first: number; address: Int32Array }[] = [];

  order = new Uint32Array(0);
  roots: WebNode[] = [];
  nodes: WebNode[] = [];
  visStamp = new Int32Array(0);
  visState = new Int8Array(0);
  private stamp = 0;
  private readonly sentMasks = new WeakMap<Set<number>, Uint8Array>();
  private builtCount = -1;

  constructor(originCell: Vec3 = [0, 0, 0], unitPc = 1, style: WebStyle = 'web') {
    this.originCell = [...originCell];
    this.unitMpc = unitPc / UNIVERSE_CELL_PC;
    this.style = style;
  }

  private reserve(need: number) {
    if (need <= this.capacity) return;
    const next = Math.max(need, this.capacity ? 2 * this.capacity : 1024);
    const grow = <T extends Float32Array | Uint8Array | Int16Array | Int32Array>(
      old: T, Make: new (n: number) => T,
    ) => {
      const arr = new Make(next);
      arr.set(old.subarray(0, this.count) as never);
      return arr;
    };
    this.xMpc = grow(this.xMpc, Float32Array);
    this.yMpc = grow(this.yMpc, Float32Array);
    this.zMpc = grow(this.zMpc, Float32Array);
    this.haloMassSun = grow(this.haloMassSun, Float32Array);
    this.lightSun = grow(this.lightSun, Float32Array);
    this.form = grow(this.form, Uint8Array);
    this.tile12X = grow(this.tile12X, Int16Array);
    this.tile12Y = grow(this.tile12Y, Int16Array);
    this.tile12Z = grow(this.tile12Z, Int16Array);
    this.sub12 = grow(this.sub12, Uint8Array);
    this.delivery = grow(this.delivery, Int32Array);
    this.capacity = next;
  }

  addTile(_key: LatticeCell, rows: FarEntries) {
    const deliveryIndex = this.deliveries++;
    const n = rows.count;
    this.tiles.push({ first: this.count, address: rows.address });
    if (!n) return;
    this.reserve(this.count + n);
    const words = new DataView(rows.gpu);
    const [ox, oy, oz] = this.originCell;
    let at = this.count;
    for (let i = 0; i < n; i++, at++) {
      const gpuOff = i * ENTRY_BYTES;
      const mx = words.getInt32(gpuOff, true) - ox + rows.offset[3 * i]!;
      const my = words.getInt32(gpuOff + 4, true) - oy + rows.offset[3 * i + 1]!;
      const mz = words.getInt32(gpuOff + 8, true) - oz + rows.offset[3 * i + 2]!;
      this.xMpc[at] = mx;
      this.yMpc[at] = my;
      this.zMpc[at] = mz;
      this.haloMassSun[at] = rows.rank[i]!;
      this.lightSun[at] = Math.max(rows.light[8 * i + 4]!, 1);
      this.form[at] = (words.getUint16(gpuOff + 18, true) >> 4) & 15;
      const addrOff = 7 * i;
      const gLevel = rows.address[addrOff]!;
      const hash = rows.name[2 * i]!;
      const lx12 = lagrangian12(gLevel, rows.address[addrOff + 1]!, hash);
      const ly12 = lagrangian12(gLevel, rows.address[addrOff + 2]!, hash >>> 1);
      const lz12 = lagrangian12(gLevel, rows.address[addrOff + 3]!, hash >>> 2);
      this.tile12X[at] = lx12 >> 6;
      this.tile12Y[at] = ly12 >> 6;
      this.tile12Z[at] = lz12 >> 6;
      this.sub12[at] = (((lx12 >> 4) & 3) << 4) | (((ly12 >> 4) & 3) << 2) | ((lz12 >> 4) & 3);
      this.delivery[at] = deliveryIndex;
    }
    this.count = at;
    this.builtCount = -1;
  }

  setPositions(positions: Float64Array, count: number, keys?: readonly string[]) {
    this.count = 0;
    this.deliveries = 1;
    this.builtCount = -1;
    if (!count) {
      this.roots = [];
      this.nodes = [];
      this.visStamp = new Int32Array(0);
      this.visState = new Int8Array(0);
      return;
    }
    this.reserve(count);
    const scale = this.unitMpc;
    for (let i = 0; i < count; i++) {
      const mx = positions[3 * i]! * scale;
      const my = positions[3 * i + 1]! * scale;
      const mz = positions[3 * i + 2]! * scale;
      this.xMpc[i] = mx;
      this.yMpc[i] = my;
      this.zMpc[i] = mz;
      this.haloMassSun[i] = LEAST[0];
      this.lightSun[i] = LIGHT_TOP_SUN;
      this.form[i] = 0;
      this.delivery[i] = 0;
      const key = keys?.[i];
      const parts = key ? key.split('/') : undefined;
      const gLevel = parts && parts.length >= 4 ? Number(parts[0]) : NaN;
      if (Number.isInteger(gLevel) && gLevel >= COARSEST && gLevel <= DEEPEST) {
        const lx12 = lagrangian12(gLevel, Number(parts![1]), i);
        const ly12 = lagrangian12(gLevel, Number(parts![2]), i >>> 1);
        const lz12 = lagrangian12(gLevel, Number(parts![3]), i >>> 2);
        this.tile12X[i] = lx12 >> 6;
        this.tile12Y[i] = ly12 >> 6;
        this.tile12Z[i] = lz12 >> 6;
        this.sub12[i] = (((lx12 >> 4) & 3) << 4) | (((ly12 >> 4) & 3) << 2) | ((lz12 >> 4) & 3);
      } else {
        const lx12 = Math.floor(mx * 8);
        const ly12 = Math.floor(my * 8);
        const lz12 = Math.floor(mz * 8);
        this.tile12X[i] = lx12 >> 6;
        this.tile12Y[i] = ly12 >> 6;
        this.tile12Z[i] = lz12 >> 6;
        this.sub12[i] = (((lx12 >> 4) & 3) << 4) | (((ly12 >> 4) & 3) << 2) | ((lz12 >> 4) & 3);
      }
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

  sentMaskFor(sent: Set<number>): Uint8Array {
    const needed = 2 * this.nodes.length;
    let mask = this.sentMasks.get(sent);
    if (!mask || mask.length < needed) {
      mask = new Uint8Array(Math.max(needed, 64));
      for (const slot of sent) if (slot >= 0 && slot < mask.length) mask[slot] = 1;
      this.sentMasks.set(sent, mask);
    } else if (sent.size === 0) {
      mask.fill(0);
    }
    return mask;
  }

  ensureBuilt() {
    if (this.builtCount === this.count) return;
    this.builtCount = this.count;
    this.nodes = [];
    this.roots = [];
    const n = this.count;
    if (!n) return;

    const headByTile = new Map<number, number>();
    const countsByTile = new Map<number, number>();
    const link = new Int32Array(n);
    const { tile12X, tile12Y, tile12Z, xMpc, yMpc, zMpc, haloMassSun, lightSun, form, sub12, delivery } = this;
    for (let i = n - 1; i >= 0; i--) {
      const k = tileKey30(tile12X[i]!, tile12Y[i]!, tile12Z[i]!);
      const prev = headByTile.get(k);
      link[i] = prev === undefined ? -1 : prev;
      headByTile.set(k, i);
      countsByTile.set(k, (countsByTile.get(k) ?? 0) + 1);
    }

    this.order = new Uint32Array(n);
    let cursor = 0;
    let currentLevel: WebNode[] = [];
    const topBuf = new Int32Array(TOP_MASSIVE);

    for (const [k, head] of headByTile) {
      const tz = ((k >> 20) & 1023) - 512;
      const ty = ((k >> 10) & 1023) - 512;
      const tx = (k & 1023) - 512;
      const start = cursor;
      let loX = Infinity, loY = Infinity, loZ = Infinity;
      let hiX = -Infinity, hiY = -Infinity, hiZ = -Infinity;
      let firstDel = Infinity, lastDel = -1;
      let topLen = 0;
      const moments = emptyMoments();
      const totalInTile = countsByTile.get(k)!;
      const needSub = totalInTile > DIRECT_LEAF_MAX;
      const sub64 = needSub ? Array.from({ length: 64 }, emptyMoments) : undefined;
      const octants = Array.from({ length: 8 }, emptyMoments);

      for (let g = head; g >= 0; g = link[g]!) {
        this.order[cursor++] = g;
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

        const mass = haloMassSun[g]!;
        if (topLen < TOP_MASSIVE || mass > haloMassSun[topBuf[topLen - 1]!]!) {
          let pos = topLen < TOP_MASSIVE ? topLen++ : TOP_MASSIVE - 1;
          while (pos > 0 && mass > haloMassSun[topBuf[pos - 1]!]!) {
            topBuf[pos] = topBuf[pos - 1]!;
            pos--;
          }
          topBuf[pos] = g;
        }
      }

      const index = this.nodes.length;
      const midX = 0.5 * (loX + hiX), midY = 0.5 * (loY + hiY), midZ = 0.5 * (loZ + hiZ);
      const halfX = 0.5 * (hiX - loX), halfY = 0.5 * (hiY - loY), halfZ = 0.5 * (hiZ - loZ);
      const radiusMpc = Math.hypot(halfX, halfY, halfZ);
      const node: WebNode = {
        index, level: DEEPEST, cell: [tx, ty, tz], key: k,
        loX, loY, loZ, hiX, hiY, hiZ, midX, midY, midZ, halfX, halfY, halfZ,
        radiusMpc, radiusM: mpcToMetres(radiusMpc),
        errorMpc: 0, errorM: 0,
        firstDelivery: firstDel, lastDelivery: lastDel,
        moments, children: [], top: topBuf.slice(0, topLen),
        start, end: cursor, octants, sub64,
      };
      node.errorMpc = this.computeErrorMpc(node);
      node.errorM = mpcToMetres(node.errorMpc);
      this.nodes.push(node);
      currentLevel.push(node);
    }

    for (let level = DEEPEST - 1; level >= COARSEST; level--) {
      const byParent = new Map<number, WebNode[]>();
      for (const child of currentLevel) {
        const px = child.cell[0] >> 1, py = child.cell[1] >> 1, pz = child.cell[2] >> 1;
        const pk = tileKey30(px, py, pz);
        let list = byParent.get(pk);
        if (!list) byParent.set(pk, list = []);
        list.push(child);
      }
      const nextLevel: WebNode[] = [];
      for (const [pk, children] of byParent) {
        children.sort((a, b) => a.key - b.key);
        const pz = ((pk >> 20) & 1023) - 512;
        const py = ((pk >> 10) & 1023) - 512;
        const px = (pk & 1023) - 512;
        let loX = Infinity, loY = Infinity, loZ = Infinity;
        let hiX = -Infinity, hiY = -Infinity, hiZ = -Infinity;
        let firstDel = Infinity, lastDel = -1;
        const moments = emptyMoments();
        let topLen = 0;
        for (const c of children) {
          if (c.loX < loX) loX = c.loX; if (c.hiX > hiX) hiX = c.hiX;
          if (c.loY < loY) loY = c.loY; if (c.hiY > hiY) hiY = c.hiY;
          if (c.loZ < loZ) loZ = c.loZ; if (c.hiZ > hiZ) hiZ = c.hiZ;
          if (c.firstDelivery < firstDel) firstDel = c.firstDelivery;
          if (c.lastDelivery > lastDel) lastDel = c.lastDelivery;
          addMoments(moments, c.moments);
          for (let j = 0; j < c.top.length; j++) {
            const g = c.top[j]!, mass = haloMassSun[g]!;
            if (topLen < TOP_MASSIVE || mass > haloMassSun[topBuf[topLen - 1]!]!) {
              let pos = topLen < TOP_MASSIVE ? topLen++ : TOP_MASSIVE - 1;
              while (pos > 0 && mass > haloMassSun[topBuf[pos - 1]!]!) {
                topBuf[pos] = topBuf[pos - 1]!;
                pos--;
              }
              topBuf[pos] = g;
            }
          }
        }
        const index = this.nodes.length;
        const midX = 0.5 * (loX + hiX), midY = 0.5 * (loY + hiY), midZ = 0.5 * (loZ + hiZ);
        const halfX = 0.5 * (hiX - loX), halfY = 0.5 * (hiY - loY), halfZ = 0.5 * (hiZ - loZ);
        const radiusMpc = Math.hypot(halfX, halfY, halfZ);
        const node: WebNode = {
          index, level, cell: [px, py, pz], key: pk,
          loX, loY, loZ, hiX, hiY, hiZ, midX, midY, midZ, halfX, halfY, halfZ,
          radiusMpc, radiusM: mpcToMetres(radiusMpc),
          errorMpc: 0, errorM: 0,
          firstDelivery: firstDel, lastDelivery: lastDel,
          moments, children, top: topBuf.slice(0, topLen),
          start: 0, end: 0,
        };
        for (const c of children) c.parent = node;
        node.errorMpc = this.computeErrorMpc(node);
        node.errorM = mpcToMetres(node.errorMpc);
        this.nodes.push(node);
        nextLevel.push(node);
      }
      currentLevel = nextLevel;
    }
    this.roots = currentLevel.sort((a, b) => a.key - b.key);
    this.visStamp = new Int32Array(this.nodes.length);
    this.visState = new Int8Array(this.nodes.length);
    this.stamp = 0;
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

  private subIndexIn(node: WebNode, g: number): number {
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
    shape: number, parentX: number, parentY: number, parentZ: number, parentErrorM: number,
  ) {
    const scale = 1 / this.unitMpc;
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
      words[at + 10] = shape | EMERGE_SHAPE_BIT;
      floats[at + 11] = parentErrorM;
    } else {
      floats[at + 4] = Math.fround(x - hx);
      floats[at + 5] = Math.fround(y - hy);
      floats[at + 6] = Math.fround(z - hz);
      words[at + 7] = spaceIndex;
      floats[at + 8] = sizePx;
      floats[at + 9] = leastPx;
      words[at + 10] = shape;
      floats[at + 11] = 0;
    }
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
      if (cur.level === DEEPEST) for (let i = cur.start; i < cur.end; i++) indices.push(this.order[i]!);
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
        this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, colour, sizePx, leastPx, shape, px, py, pz, pErr);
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
    const summaries: (SummaryMark & { subIdx: number })[] = [];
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
        this.xMpc[g]!, this.yMpc[g]!, this.zMpc[g]!, colour, sizePx, leastPx, shape, px, py, pz, pErr);
    }

    const shape = this.style === 'neighbours' ? Shape.diamond : Shape.square;
    for (const s of summaries) {
      counts[idx] = s.count;
      standsFor += s.count;
      summedLightSun += s.summedLightSun;
      const leastPx = this.style === 'neighbours' ? 2 : s.sizePx;
      const [px, py, pz, pErr] = this.parentOriginForSub(node, s.subIdx, s.middleMpc);
      this.writeMark(floats, words, idx * MARK_STRIDE, spaceIndex,
        s.middleMpc[0], s.middleMpc[1], s.middleMpc[2], s.colour, s.sizePx, leastPx, shape, px, py, pz, pErr);
      idx++;
    }
    void topSet;
    return node.closedMarks = { words, markCount, standsFor, summedLightSun, counts, summaries, spaceIndex };
  }

  /** Level, cell, slot, satellite and satellite of that of a galaxy by its number; none where only places came. */
  addressOf(number: number): Int32Array | undefined {
    const tile = this.tiles[this.delivery[number]!];
    return tile && tile.address.subarray(7 * (number - tile.first), 7 * (number - tile.first) + 7);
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
