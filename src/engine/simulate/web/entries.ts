import { type Vec3, PC_PER_KM, UNIVERSE_CELL_PC } from '../../../core/physics/frames/coordinates';
import { DEEPEST, LEAST } from '../../../universe/catalogue/hosts';
import { FINEST } from '../../../universe/web/tree';
import { type FarEntries, type LatticeCell, ENTRY_BYTES } from '../../../universe/interface';
import { pickRows } from '../../../universe/catalogue/entries';
import { COARSEST } from '../../../universe/address/field';
import { GROW_S, growFrom } from '../../run/level/growth';

// source: universe/census/galaxy.ts r-band luminosity at LEAST[2] (4e9 Msun) and LEAST[0] (3e11 Msun)
export const LIGHT_TOP_SUN = 4e9;

export type GrowsFrom = (address: Int32Array) => Vec3 | undefined;
interface Growth { from: GrowsFrom; bornS: number }
export interface TileBounds { loMpc: Vec3; hiMpc: Vec3 }

const pcToMetres = (lengthPc: number) => lengthPc * 1000 / PC_PER_KM;
export const mpcToMetres = (lengthMpc: number) => pcToMetres(lengthMpc * UNIVERSE_CELL_PC);

export const tileKey30 = (tx: number, ty: number, tz: number) =>
  ((tx + 512) & 1023) + (((ty + 512) & 1023) << 10) + (((tz + 512) & 1023) << 20);

function lagrangian12(gLevel: number, addr: number, tieBit = 0) {
  const shift = DEEPEST - gLevel;
  // source: peaks.ts:62 centres peak cells [6..9] on addr * h; hosts.ts:239,244 shifts law cells [10..12] by +0.5 Mpc (+4 eighth-Mpc)
  if (gLevel <= FINEST) return (addr << shift) - (tieBit & 1);
  return (addr << shift) + (shift > 0 ? 1 << (shift - 1) : 0) - 4;
}

type WebStyle = 'web' | 'neighbours';

export abstract class WebEntries<Node extends { parent?: Node }> {
  originCell: Vec3;
  readonly unitMpc: number;
  readonly style: WebStyle;
  private capacity = 0;
  count = 0;
  private high = 0;
  deliveries = 0;
  xMpc = new Float64Array(0);
  yMpc = new Float64Array(0);
  zMpc = new Float64Array(0);
  private placesMpc = new Float64Array(0);
  haloMassSun = new Float32Array(0);
  lightSun = new Float32Array(0);
  form = new Uint8Array(0);
  tile12X = new Int32Array(0);
  tile12Y = new Int32Array(0);
  tile12Z = new Int32Array(0);
  sub12 = new Uint8Array(0);
  delivery = new Int32Array(0);
  private readonly blocks = new Map<number, { first: number; count: number; address?: Int32Array; tile: string; growth?: Growth }>();
  private readonly tiles = new Map<string, number[]>();
  private spare: { first: number; count: number }[] = [];

  roots: Node[] = [];
  protected readonly leaves = new Map<number, { cell: Vec3; members: number[] }>();
  protected readonly at = Array.from({ length: DEEPEST + 1 }, () => new Map<number, Node>());
  protected dirty = new Map<number, Vec3>();
  protected freeIndices: number[] = [];
  protected indices = 0;
  protected retired: number[] = [];

  constructor(originCell: Vec3 = [0, 0, 0], unitPc = 1, style: WebStyle = 'web') {
    this.originCell = [...originCell];
    this.unitMpc = unitPc / UNIVERSE_CELL_PC;
    this.style = style;
  }

  get nodes(): Node[] { return this.at.flatMap(level => [...level.values()]); }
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
    this.xMpc = grow(this.xMpc, Float64Array);
    this.yMpc = grow(this.yMpc, Float64Array);
    this.zMpc = grow(this.zMpc, Float64Array);
    this.placesMpc = grow(this.placesMpc, Float64Array, 3);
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
    this.placesMpc[3 * g] = x;
    this.placesMpc[3 * g + 1] = y;
    this.placesMpc[3 * g + 2] = z;
    this.xMpc[g] = x - this.originCell[0];
    this.yMpc[g] = y - this.originCell[1];
    this.zMpc[g] = z - this.originCell[2];
  }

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
    const seen = new Set<Node>();
    for (const { first, count } of blocks) for (let g = first; g < first + count; g++) {
      let node = this.at[DEEPEST]!.get(tileKey30(this.tile12X[g]!, this.tile12Y[g]!, this.tile12Z[g]!));
      for (; node && !seen.has(node); node = node.parent) {
        seen.add(node);
        this.invalidate(node);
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
    const loMpc: Vec3 = [Infinity, Infinity, Infinity], hiMpc: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const at = first + i, gpuOff = i * ENTRY_BYTES;
      const x = words.getInt32(gpuOff, true) + rows.offset[3 * i]!;
      const y = words.getInt32(gpuOff + 4, true) + rows.offset[3 * i + 1]!;
      const z = words.getInt32(gpuOff + 8, true) + rows.offset[3 * i + 2]!;
      this.place(at, x, y, z);
      loMpc[0] = Math.min(loMpc[0], x); loMpc[1] = Math.min(loMpc[1], y); loMpc[2] = Math.min(loMpc[2], z);
      hiMpc[0] = Math.max(hiMpc[0], x); hiMpc[1] = Math.max(hiMpc[1], y); hiMpc[2] = Math.max(hiMpc[2], z);
      this.haloMassSun[at] = rows.rank[i]!;
      this.lightSun[at] = Math.max(rows.light[8 * i + 4]!, 1);
      this.form[at] = (words.getUint16(gpuOff + 18, true) >> 4) & 15;
      this.delivery[at] = deliveryIndex;
      const addrOff = 7 * i, gLevel = rows.address[addrOff]!, hash = rows.name[2 * i]!;
      this.bin(at, lagrangian12(gLevel, rows.address[addrOff + 1]!, hash), lagrangian12(gLevel, rows.address[addrOff + 2]!, hash >>> 1),
        lagrangian12(gLevel, rows.address[addrOff + 3]!, hash >>> 2));
    }
    this.count += n;
    return { loMpc, hiMpc };
  }

  replaceTile(key: LatticeCell, rows: FarEntries, growth?: Growth) {
    const tile = `${key.level}/${key.cell.join('/')}`, previous = new Map<string, Vec3>();
    if (growth) for (const delivery of this.tiles.get(tile) ?? []) {
      const { first, count, address } = this.blocks.get(delivery)!;
      for (let i = 0; i < count; i++) {
        const at = 3 * (first + i);
        previous.set(address!.subarray(7 * i, 7 * i + 7).join(), [this.placesMpc[at]!, this.placesMpc[at + 1]!, this.placesMpc[at + 2]!]);
      }
    }
    this.dropTile(key);
    return this.addTile(key, rows, growth && { ...growth, from: address => previous.get(address.join()) ?? growth.from(address) });
  }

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

  rebase(originCell: Vec3) {
    this.originCell = [...originCell];
    for (const { first, count } of this.blocks.values()) for (let g = first; g < first + count; g++)
      this.place(g, this.placesMpc[3 * g]!, this.placesMpc[3 * g + 1]!, this.placesMpc[3 * g + 2]!);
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

  protected abstract invalidate(node: Node): void;

  protected writeGrowth(floats: Float32Array, words: Uint32Array, at: number, g: number) {
    if (!this.growing.size) return;
    const { first, address, growth } = this.blocks.get(this.delivery[g]!)!;
    const from = growth && address && growth.from(address.subarray(7 * (g - first), 7 * (g - first) + 7));
    if (!from) return;
    growFrom(floats, words, at, from.map((x, a) => (x - this.originCell[a]!) / this.unitMpc) as Vec3, growth!.bornS);
  }

  addressOf(number: number): Int32Array | undefined {
    const block = this.blocks.get(this.delivery[number]!);
    return block?.address?.subarray(7 * (number - block.first), 7 * (number - block.first) + 7);
  }
}
