import { BoundedMap } from '../../../../core/memory/cache';
import { direction, directionInto } from '../../../../core/math/geometry/cube';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

export const nodesOf = (side: number) => 6 * (side + 1) * (side + 1);
export function place(side: number, i: number): Vector3 {
  const w = side + 1, f = Math.floor(i / (w * w)), r = i - f * w * w;
  return direction(f, 2 * (r % w) / side - 1, 2 * Math.floor(r / w) / side - 1);
}

function corners(n: number, d: Vector3) {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), w = n + 1;
  const u = (d[(a + 1) % 3]! / m + 1) * n / 2, v = (d[(a + 2) % 3]! / m + 1) * n / 2, i = Math.min(Math.floor(u), n - 1), j = Math.min(Math.floor(v), n - 1), p = u - i, q = v - j, o = (f * w + j) * w + i;
  return { o, w, p, q };
}

export function readAt(t: Float32Array | Uint8Array, n: number, d: Vector3): number {
  const { o, w, p, q } = corners(n, d);
  return (t[o]! * (1 - p) + t[o + 1]! * p) * (1 - q) + (t[o + w]! * (1 - p) + t[o + w + 1]! * p) * q;
}

// source: OURS, what lies under nought at a place is part of the water that the largest share of its low corners belongs to; among high corners alone no water tells of it
export function isShutAt(shut: Uint8Array, h: Float32Array, n: number, d: Vector3): boolean | undefined {
  const { o, w, p, q } = corners(n, d);
  let isShut: boolean | undefined, most = -1;
  for (const [i, share] of [[o, (1 - p) * (1 - q)], [o + 1, p * (1 - q)], [o + w, (1 - p) * q], [o + w + 1, p * q]] as const) if (h[i]! <= 0 && share > most) { most = share; isShut = !!shut[i]; }
  return isShut;
}

// source: OURS, `at` names the basin of each node, and `drains` marks those that stand outside every basin and under the level of one beside them: their water goes another way
export interface BasinNodes { readonly at: Uint16Array; readonly drains: Uint8Array }
// source: categorical bilinear interpolation, a basin receives the weights of its corners and unassigned corners have no vote. OURS, none reaches a place whose own node drains another way
export function basinAt({ at, drains }: BasinNodes, n: number, d: Vector3): number {
  const { o, w, p, q } = corners(n, d);
  const a = at[o]!, b = at[o + 1]!, c = at[o + w]!, e = at[o + w + 1]!;
  if (a === b && a === c && a === e) return a;
  let basin = 0, best = 0;
  for (const id of [a, b, c, e]) {
    if (!id || id === basin) continue;
    const top = (a === id ? 1 - p : 0) + (b === id ? p : 0);
    const bottom = (c === id ? 1 - p : 0) + (e === id ? p : 0);
    const weight = (1 - q) * top + q * bottom;
    if (weight > best || weight === best && id < basin) { basin = id; best = weight; }
  }
  return basin && drains[o + Math.round(p) + w * Math.round(q)] ? 0 : basin;
}

const known = new WeakMap<Float32Array, { held: Float32Array; weight: Float32Array }>();
// source: OURS, a field that holds less than nothing where it has no value (the age of a sea floor on land) is read from the corners that hold one, each by its share, and is NaN where none does
export function readKnownAt(t: Float32Array, n: number, d: Vector3): number {
  let parts = known.get(t);
  if (!parts) known.set(t, parts = { held: t.map(v => v >= 0 ? v : 0), weight: t.map(v => v >= 0 ? 1 : 0) });
  const weight = readAt(parts.weight, n, d);
  return weight > 0 ? readAt(parts.held, n, d) / weight : NaN;
}

export interface Net {
  readonly side: number;
  readonly dirs: Float32Array;
  readonly same: Int32Array;
  readonly beside: Int32Array;
  near(i: number): Int32Array;
  dir(i: number): Vector3;
}
export const NEIGHBOURS_PER_NODE = 8;

export function nodeNear(side: number, d: Vector3): number {
  const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]), a = x >= y && x >= z ? 0 : y >= z ? 1 : 2, m = Math.abs(d[a]!), f = 2 * a + Number(d[a]! < 0), w = side + 1;
  return (f * w + Math.round((d[(a + 2) % 3]! / m + 1) * side / 2)) * w + Math.round((d[(a + 1) % 3]! / m + 1) * side / 2);
}

function make(side: number): Net {
  const n = nodesOf(side), w = side + 1, dirs = new Float32Array(3 * n), same = new Int32Array(n), beside = new Int32Array(NEIGHBOURS_PER_NODE * n).fill(-1);
  const point: Vector3 = [0, 0, 0];
  for (let face = 0, i = 0; face < 6; face++) for (let y = 0; y < w; y++) for (let x = 0; x < w; x++, i++) {
    directionInto(point, face, 2 * x / side - 1, 2 * y / side - 1);
    dirs[3 * i] = point[0];
    dirs[3 * i + 1] = point[1];
    dirs[3 * i + 2] = point[2];
  }
  const dir = (i: number): Vector3 => [dirs[3 * i]!, dirs[3 * i + 1]!, dirs[3 * i + 2]!];
  for (let i = 0; i < n; i++) {
    const x = i % w, y = Math.floor(i / w) % w;
    same[i] = x && y && x < side && y < side ? i : nodeNear(side, dir(i));
  }
  for (let i = 0; i < n; i++) {
    const x = i % w, y = Math.floor(i / w) % w, f = Math.floor(i / (w * w)), from = NEIGHBOURS_PER_NODE * i;
    if (x > 1 && y > 1 && x < side - 1 && y < side - 1) {
      beside[from] = i - w - 1;
      beside[from + 1] = i - w;
      beside[from + 2] = i - w + 1;
      beside[from + 3] = i - 1;
      beside[from + 4] = i + 1;
      beside[from + 5] = i + w - 1;
      beside[from + 6] = i + w;
      beside[from + 7] = i + w + 1;
      continue;
    }
    let to = from;
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (a || b) {
      const X = x + a, Y = y + b, inside = X >= 0 && Y >= 0 && X <= side && Y <= side;
      const k = same[inside ? (f * w + Y) * w + X : nodeNear(side, directionInto(point, f, 2 * X / side - 1, 2 * Y / side - 1))]!;
      let had = k === i;
      for (let q = from; q < to && !had; q++) had = beside[q] === k;
      if (!had) beside[to++] = k;
    }
  }
  const near = (i: number) => {
    const from = NEIGHBOURS_PER_NODE * i;
    let to = from;
    while (to < from + NEIGHBOURS_PER_NODE && beside[to]! >= 0) to++;
    return beside.subarray(from, to);
  };
  return { side, dirs, same, beside, near, dir };
}

// source: OURS, the globe, its crust, its climate and one more
const made = new BoundedMap<number, Net>(4);
export const netOf = (side: number): Net => made.getOrMake(side, () => make(side));

export interface Flood { readonly to: Int32Array; readonly fill: Float32Array; readonly order: Int32Array }

type FloodInputs = [net: Net, isSea: (i: number) => boolean, ground: Float32Array, step: (i: number) => number];

// source: Barnes et al. 2014 (priority-flood)
export function flood(...inputs: FloodInputs): Flood;
export function flood(...inputs: [...FloodInputs, targets: Uint8Array]): Pick<Flood, 'fill'>;
export function flood({ side, same, beside }: Net, isSea: (i: number) => boolean, ground: Float32Array,
  step: (i: number) => number, targets?: Uint8Array): Flood | Pick<Flood, 'fill'> {
  const n = nodesOf(side), fill = new Float32Array(n), seen = new Uint8Array(n), heap = new Int32Array(n);
  const paths = targets ? undefined : { to: new Int32Array(n).fill(-1), order: new Int32Array(n) };
  let size = 0, count = 0, remaining = 0;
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
  for (let i = 0; i < n; i++) if (same[i] === i) {
    if (isSea(i)) wet[i] = seen[i] = 1;
    else if (targets?.[i]) remaining++;
  }
  for (let i = 0; i < n; i++) if (wet[i]) for (let k = NEIGHBOURS_PER_NODE * i; k < NEIGHBOURS_PER_NODE * (i + 1) && beside[k]! >= 0; k++) if (!wet[beside[k]!]) { push(i); break; }
  while (size) {
    const i = pop(), z = fill[i]!;
    if (paths && !wet[i]) paths.order[count++] = i;
    for (let k = NEIGHBOURS_PER_NODE * i; k < NEIGHBOURS_PER_NODE * (i + 1); k++) {
      const j = beside[k]!;
      if (j < 0) break;
      if (seen[j]) continue;
      seen[j] = 1;
      if (paths) paths.to[j] = i;
      fill[j] = Math.max(ground[j]!, z + step(j));
      if (targets?.[j] && --remaining === 0) return { fill };
      push(j);
    }
  }
  return paths ? { to: paths.to, fill, order: paths.order.slice(0, count) } : { fill };
}
