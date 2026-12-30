const OUT = 0, NONE = -1, DIAGONAL = 0.7071, HALVINGS = 36;

interface Node {
  kids?: readonly [number, number];
  up: number;
  readonly from: number;
  brim: number;
  feed: number;
  readonly v0: number;
  readonly a0: number;
  readonly own: number[];
  readonly sum: number[];
  open: boolean;
}

const node = (from: number, v0 = 0, a0 = 0, kids?: readonly [number, number]): Node =>
  ({ kids, up: NONE, from, brim: Infinity, feed: 0, v0, a0, own: [], sum: [], open: false });

const holds = (q: Node, z: number): number => {
  let low = 0, high = q.own.length;
  while (low < high) { const middle = (low + high) >> 1; if (q.own[middle]! < z) low = middle + 1; else high = middle; }
  return q.v0 + q.a0 * (z - q.from) + low * z - (low > 0 ? q.sum[low - 1]! : 0);
};

const levelOf = (q: Node, water: number): number => {
  let low = q.from, high = Number.isFinite(q.brim) ? q.brim : q.from + 100;
  for (let n = 0; n < HALVINGS; n++) { const middle = 0.5 * (low + high); if (holds(q, middle) < water) low = middle; else high = middle; }
  return 0.5 * (low + high);
};

const rootOf = (roots: number[], a: number): number => {
  while (roots[a] !== a) { roots[a] = roots[roots[a]!]!; a = roots[a]!; }
  return a;
};

const AROUND = [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-1, -1, DIAGONAL], [1, -1, DIAGONAL], [-1, 1, DIAGONAL], [1, 1, DIAGONAL]] as const;

export class Hollows {
  private readonly nodes: Node[] = [node(-Infinity)];
  private readonly of: Int32Array;

  // source: cloud/planet-weather wet.rs Hollows::new, the same pass over the heights from the lowest up.
  constructor(private readonly heights: Float32Array, readonly across: number) {
    const n = across, all = n * n;
    const order = Array.from({ length: all }, (_, i) => i).sort((a, b) => heights[a]! - heights[b]! || a - b);
    this.nodes[0]!.open = true;
    const roots = [0];
    this.of = new Int32Array(all).fill(NONE);
    const leaf = new Int32Array(all).fill(NONE);
    for (const c of order) {
      const x = c % n, y = (c - x) / n, z = heights[c]!;
      const seen: number[] = [];
      let best = 0, to: number = NONE;
      if (x === 0 || y === 0 || x + 1 === n || y + 1 === n) { seen.push(OUT); to = OUT; best = 1e9; }
      for (const [dx, dy, weight] of AROUND) {
        const a = x + dx, b = y + dy;
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a;
        if (this.of[q] === NONE) continue;
        const root = rootOf(roots, this.of[q]!);
        if (!seen.includes(root)) seen.push(root);
        const steep = (z - heights[q]!) * weight;
        if (steep > best || to === NONE) { best = steep; to = leaf[q]!; }
      }
      let me: number;
      if (!seen.length) {
        me = to = this.nodes.length;
        this.nodes.push(node(z));
        roots.push(me);
      } else me = this.join(seen, roots, z);
      this.of[c] = me;
      leaf[c] = to;
      if (to !== OUT) this.nodes[to]!.feed += 1;
      const mine = this.nodes[me]!;
      if (!mine.open) { mine.sum.push((mine.sum.at(-1) ?? 0) + z); mine.own.push(z); }
    }
  }

  private join(seen: readonly number[], roots: number[], z: number): number {
    let a = seen[0]!;
    for (let i = 1; i < seen.length; i++) {
      const b = seen[i]!, openA = this.nodes[a]!.open, openB = this.nodes[b]!.open;
      if (openA && openB) { roots[Math.max(a, b)] = Math.min(a, b); a = Math.min(a, b); continue; }
      if (openA || openB) {
        const open = openA ? a : b, shut = openA ? b : a;
        this.nodes[shut]!.brim = z;
        roots[shut] = open;
        a = open;
        continue;
      }
      const id = this.nodes.length, left = this.nodes[a]!, right = this.nodes[b]!;
      this.nodes.push(node(z, holds(left, z) + holds(right, z), left.a0 + left.own.length + right.a0 + right.own.length, [a, b]));
      roots.push(id);
      for (const q of [a, b]) { this.nodes[q]!.brim = z; this.nodes[q]!.up = id; roots[q] = id; }
      a = id;
    }
    return a;
  }

  fill(runM: number): Float32Array {
    const count = this.nodes.length, take = new Float64Array(count), level = new Float32Array(count).fill(NaN);
    const room = this.nodes.map(q => Number.isFinite(q.brim) ? holds(q, q.brim) : 0);
    for (let i = 1; i < count; i++) {
      const q = this.nodes[i]!;
      take[i] = q.kids ? take[q.kids[0]]! + take[q.kids[1]]! : q.feed * runM;
    }
    for (let i = count - 1; i >= 1; i--) {
      const q = this.nodes[i]!;
      if (q.open) continue;
      const water = q.up === NONE ? Math.min(take[i]!, room[i]!) : take[i]!;
      take[i] = water;
      if (q.up !== NONE && !Number.isNaN(level[q.up]!)) { level[i] = level[q.up]!; continue; }
      if (q.kids && water < q.v0 - 1e-9) {
        const [a, b] = q.kids;
        let x = take[a]!, y = take[b]!;
        const share = water / Math.max(x + y, 1e-12);
        x *= share; y *= share;
        if (x > room[a]!) { y += x - room[a]!; x = room[a]!; }
        if (y > room[b]!) { x = Math.min(x + y - room[b]!, room[a]!); y = room[b]!; }
        take[a] = x; take[b] = y;
      } else if (water > 0) level[i] = levelOf(q, water);
    }
    return Float32Array.from(this.heights, (height, c) => {
      const own = this.of[c]!, surface = level[own]!;
      return own !== OUT && surface > height ? surface : NaN;
    });
  }
}
