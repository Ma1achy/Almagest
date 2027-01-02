const SIDE = 32, WIDE = 2097152;

export class PlaneGrid {
  private readonly tiles = new Map<number, Float64Array>();
  private lastKey = NaN;
  private last: Float64Array = new Float64Array(0);

  constructor(private readonly cellM: number, private readonly nodeAt: (i: number, j: number) => number) {}

  node(i: number, j: number): number {
    const a = Math.floor(i / SIDE), b = Math.floor(j / SIDE), key = (a + WIDE) * 2 * WIDE + b + WIDE;
    if (key !== this.lastKey) {
      let tile = this.tiles.get(key);
      if (!tile) this.tiles.set(key, tile = new Float64Array(SIDE * SIDE).fill(NaN));
      this.lastKey = key;
      this.last = tile;
    }
    const tile = this.last, at = (i - a * SIDE) * SIDE + j - b * SIDE, held = tile[at]!;
    return Number.isNaN(held) ? tile[at] = this.nodeAt(i, j) : held;
  }

  at(xM: number, yM: number): number {
    const u = xM / this.cellM, v = yM / this.cellM, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    // source: OURS, a place on a line of the grid has no share of the nodes beside it, and a node may be dear to read
    const near = a ? this.node(i, j) * (1 - a) + this.node(i + 1, j) * a : this.node(i, j);
    if (!b) return near;
    return near * (1 - b) + (a ? this.node(i, j + 1) * (1 - a) + this.node(i + 1, j + 1) * a : this.node(i, j + 1)) * b;
  }
}
