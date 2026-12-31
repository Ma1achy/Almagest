import { direction } from '../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

export const nodesOf = (side: number) => 6 * (side + 1) * (side + 1);
export function place(side: number, i: number): Vector3 {
  const w = side + 1, f = Math.floor(i / (w * w)), r = i - f * w * w;
  return direction(f, 2 * (r % w) / side - 1, 2 * Math.floor(r / w) / side - 1);
}

export function readAt(t: Float32Array | Uint8Array, n: number, d: Vector3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), w = n + 1;
  const u = (d[(a + 1) % 3]! / m + 1) * n / 2, v = (d[(a + 2) % 3]! / m + 1) * n / 2, i = Math.min(Math.floor(u), n - 1), j = Math.min(Math.floor(v), n - 1), p = u - i, q = v - j, o = (f * w + j) * w + i;
  return (t[o]! * (1 - p) + t[o + 1]! * p) * (1 - q) + (t[o + w]! * (1 - p) + t[o + w + 1]! * p) * q;
}

export interface Net {
  readonly side: number;
  readonly dirs: Float32Array;
  /** Of the two or three nodes that lie at one place on an edge of the cube, the one that stands for all. */
  readonly same: Int32Array;
  /** Eight places a node, and -1 behind the last neighbour. */
  readonly beside: Int32Array;
  near(i: number): Int32Array;
  dir(i: number): Vector3;
}
const ROW = 8;

export function nodeNear(side: number, d: Vector3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), w = side + 1;
  return (f * w + Math.round((d[(a + 2) % 3]! / m + 1) * side / 2)) * w + Math.round((d[(a + 1) % 3]! / m + 1) * side / 2);
}

function make(side: number): Net {
  const n = nodesOf(side), w = side + 1, dirs = new Float32Array(3 * n), same = new Int32Array(n), beside = new Int32Array(ROW * n).fill(-1);
  for (let i = 0; i < n; i++) dirs.set(place(side, i), 3 * i);
  const dir = (i: number): Vector3 => [dirs[3 * i]!, dirs[3 * i + 1]!, dirs[3 * i + 2]!];
  for (let i = 0; i < n; i++) {
    const x = i % w, y = Math.floor(i / w) % w;
    same[i] = x && y && x < side && y < side ? i : nodeNear(side, dir(i));
  }
  for (let i = 0; i < n; i++) {
    const x = i % w, y = Math.floor(i / w) % w, f = Math.floor(i / (w * w)), from = ROW * i;
    let to = from;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (a || b) {
      const X = x + a, Y = y + b, inside = X >= 0 && Y >= 0 && X <= side && Y <= side;
      const k = same[inside ? (f * w + Y) * w + X : nodeNear(side, direction(f, 2 * X / side - 1, 2 * Y / side - 1))]!;
      let had = k === i;
      for (let q = from; q < to && !had; q++) had = beside[q] === k;
      if (!had) beside[to++] = k;
    }
  }
  const near = (i: number) => {
    let to = ROW * i;
    while (to < ROW * (i + 1) && beside[to]! >= 0) to++;
    return beside.subarray(ROW * i, to);
  };
  return { side, dirs, same, beside, near, dir };
}

const made = new Map<number, Net>();
export function netOf(side: number): Net {
  let net = made.get(side);
  if (!net) made.set(side, net = make(side));
  return net;
}

export interface Flood { readonly to: Int32Array; readonly fill: Float32Array; readonly order: Int32Array }

// source: Barnes et al. 2014 (priority-flood)
export function flood({ side, same, beside }: Net, isSea: (i: number) => boolean, ground: Float32Array, step: (i: number) => number): Flood {
  const n = nodesOf(side), to = new Int32Array(n).fill(-1), fill = new Float32Array(n), seen = new Uint8Array(n), order = new Int32Array(n), heap = new Int32Array(n);
  let size = 0, count = 0;
  const push = (i: number) => {
    const z = fill[i]!;
    let k = size++;
    while (k) {
      const u = k - 1 >> 1, j = heap[u]!, y = fill[j]!;
      if (!(z < y || z === y && i < j)) break;
      heap[k] = j;
      k = u;
    }
    heap[k] = i;
  };
  const pop = () => {
    const top = heap[0]!, last = heap[--size]!, z = fill[last]!;
    let k = 0;
    for (let c = 1; c < size; c = 2 * k + 1) {
      if (c + 1 < size) {
        const a = heap[c]!, b = heap[c + 1]!, x = fill[a]!, y = fill[b]!;
        if (y < x || y === x && b < a) c++;
      }
      const j = heap[c]!, y = fill[j]!;
      if (!(y < z || y === z && j < last)) break;
      heap[k] = j;
      k = c;
    }
    heap[k] = last;
    return top;
  };
  const wet = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (same[i] === i && isSea(i)) wet[i] = seen[i] = 1;
  for (let i = 0; i < n; i++) if (wet[i]) for (let k = ROW * i; k < ROW * (i + 1) && beside[k]! >= 0; k++) if (!wet[beside[k]!]) { push(i); break; }
  while (size) {
    const i = pop(), z = fill[i]!;
    if (!wet[i]) order[count++] = i;
    for (let k = ROW * i; k < ROW * (i + 1); k++) {
      const j = beside[k]!;
      if (j < 0) break;
      if (seen[j]) continue;
      seen[j] = 1;
      to[j] = i;
      fill[j] = Math.max(ground[j]!, z + step(j));
      push(j);
    }
  }
  return { to, fill, order: order.slice(0, count) };
}
