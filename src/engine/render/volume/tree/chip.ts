import { Table } from '../../../../core/memory/table';
import { VtNodeWord } from '../layout';
import type { VtTree } from './index';

export const treeWalk = { TREE_LEVELS_MOST: 24 } as const;
export const TreeChip = new Table('TREE_CHIP', {
  root: ['x', 'y', 'z', 'edge'],
  size: ['nx:u32', 'ny:u32', 'nz:u32', 'cells:u32'],
  lists: ['first:u32', 'count:u32', 'nodes:u32'],
} as const);

const LIST_COUNT_BITS = 10;
const LIST_COUNT_MOST = (1 << LIST_COUNT_BITS) - 1;

export interface CellBounds {
  readonly items: number;
  readonly revision: number;
  most(lo: readonly number[], edge: number, out: Float32Array, at: number): void;
  touches(item: number, lo: readonly number[], edge: number): boolean;
}

export class TreeOnChip {
  revision = 0;
  nodes = 0;
  lost = 0;
  private known = new Float32Array(0);
  private asked = new Uint8Array(0);
  private made = -1;
  private bounded = -1;
  private buffer = new Float32Array(4 * 1024);
  private used = 0;

  constructor(readonly tree: VtTree, readonly system: number, private readonly bounds: CellBounds, readonly key: string) {}

  get data(): Float32Array { return this.buffer.subarray(0, this.used); }
  get room(): number { return this.buffer.length / 4; }

  private bound(node: number, lo: readonly number[], edge: number): number {
    if (node >= this.asked.length) {
      const size = Math.max(1024, 2 * node), known = new Float32Array(2 * size), asked = new Uint8Array(size);
      known.set(this.known);
      asked.set(this.asked);
      this.known = known;
      this.asked = asked;
    }
    if (!this.asked[node]) {
      this.bounds.most(lo, edge, this.known, 2 * node);
      this.asked[node] = 1;
    }
    return 2 * node;
  }

  sync(): boolean {
    const { tree, system, bounds } = this, root = tree.roots[system];
    if (!root || tree.made === this.made && bounds.revision === this.bounded) return false;
    this.made = tree.made;
    this.bounded = bounds.revision;
    const first = tree.box(root.first), roots = root.dims[0] * root.dims[1] * root.dims[2];
    const order: number[] = Array.from({ length: roots }, (_, i) => root.first + i);
    const everything = Array.from({ length: bounds.items }, (_, i) => i), lists: number[] = [];
    const held: (readonly number[])[] = order.map(() => everything), rows: number[] = [];
    this.lost = 0;
    for (let i = 0; i < order.length; i++) {
      const node = order[i]!, { lo, edge } = tree.box(node), from = held[i]!;
      const own = from.length ? from.filter(item => bounds.touches(item, lo, edge)) : from;
      const child = tree.word(node, VtNodeWord.child);
      let list = 0;
      if (child) {
        rows.push(order.length);
        for (let k = 0; k < 8; k++) { order.push(child + k); held.push(own); }
      } else {
        rows.push(0);
        const count = Math.min(LIST_COUNT_MOST, own.length);
        this.lost += own.length - count;
        list = (lists.length << LIST_COUNT_BITS) | count;
        for (let k = 0; k < count; k++) lists.push(own[k]!);
      }
      const at = this.bound(node, lo, edge);
      rows.push(list, at, 0);
    }
    const head = TreeChip.rows, listFirst = head + order.length, need = 4 * (listFirst + Math.ceil(lists.length / 4));
    if (need > this.buffer.length) this.buffer = new Float32Array(2 * need);
    const words = new Uint32Array(this.buffer.buffer);
    TreeChip.write({
      root: { x: first.lo[0], y: first.lo[1], z: first.lo[2], edge: first.edge },
      size: { nx: root.dims[0], ny: root.dims[1], nz: root.dims[2], cells: head },
      lists: { first: listFirst, count: lists.length, nodes: order.length },
    }, this.buffer);
    for (let i = 0; i < order.length; i++) {
      const at = 4 * (head + i), known = rows[4 * i + 2]!;
      words[at] = rows[4 * i]!;
      words[at + 1] = rows[4 * i + 1]!;
      this.buffer[at + 2] = this.known[known]!;
      this.buffer[at + 3] = this.known[known + 1]!;
    }
    words.set(lists, 4 * listFirst);
    this.used = need;
    this.nodes = order.length;
    this.revision++;
    return true;
  }
}
