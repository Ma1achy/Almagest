import type { Faces } from '../../run/things/solid';
import { pointGapSquaredM2 } from '../solid/ground';
import type { Vector3 } from '../solid/geometry/vec';

interface Node {
  low: Vector3; high: Vector3; from: number; until: number;
  left?: Node; right?: Node;
}

export function partition({ p, f }: Faces, limit: number) {
  const order = Uint32Array.from({ length: f.length / 3 }, (_, i) => i);
  const centres = new Float64Array(f.length);
  for (let i = 0; i < f.length; i += 3) for (let k = 0; k < 3; k++) {
    centres[i + k] = p[3 * f[i]! + k]! + p[3 * f[i + 1]! + k]! + p[3 * f[i + 2]! + k]!;
  }
  function split(from: number, until: number): Node {
    const low: Vector3 = [Infinity, Infinity, Infinity], high: Vector3 = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < until; i++) {
      const at = 3 * order[i]!;
      for (let j = at; j < at + 3; j++) for (let k = 0; k < 3; k++) {
        const value = p[3 * f[j]! + k]!;
        if (value < low[k]!) low[k] = value;
        if (value > high[k]!) high[k] = value;
      }
    }
    const node: Node = { from, until, low, high };
    if (until - from <= limit) return node;
    const span = high.map((x, i) => x - low[i]!), axis = span.indexOf(Math.max(...span));
    const mid = (from + until) >>> 1;
    let start = from, end = until - 1;
    while (start < end) {
      const pivot = centres[3 * order[(start + end) >>> 1]! + axis]!;
      let i = start, j = end;
      while (i <= j) {
        while (centres[3 * order[i]! + axis]! < pivot) i++;
        while (centres[3 * order[j]! + axis]! > pivot) j--;
        if (i <= j) {
          const v = order[i]!;
          order[i++] = order[j]!;
          order[j--] = v;
        }
      }
      if (mid <= j) end = j;
      else if (mid >= i) start = i;
      else break;
    }
    node.left = split(from, mid);
    node.right = split(mid, until);
    return node;
  }
  return { root: split(0, order.length), order };
}

function outside(p: Vector3, box: Node): number {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const gap = Math.max(0, box.low[k]! - p[k]!, p[k]! - box.high[k]!);
    sum += gap * gap;
  }
  return sum;
}

export function distanceTo(faces: Faces): (p: Vector3) => number {
  const { root, order } = partition(faces, 8), { p, f } = faces;
  const tri = new Float32Array(9);
  function visit(node: Node, point: Vector3, best: number): number {
    if (node.left && node.right) {
      const a = outside(point, node.left), b = outside(point, node.right);
      if (Math.min(a, b) < best) best = visit(a <= b ? node.left : node.right, point, best);
      if (Math.max(a, b) < best) best = visit(a <= b ? node.right : node.left, point, best);
      return best;
    }
    for (let i = node.from; i < node.until && best > 0; i++) {
      const at = 3 * order[i]!;
      for (let j = 0; j < 3; j++) {
        const v = 3 * f[at + j]!;
        tri[3 * j] = p[v]!; tri[3 * j + 1] = p[v + 1]!; tri[3 * j + 2] = p[v + 2]!;
      }
      best = Math.min(best, pointGapSquaredM2(tri, 0, point));
    }
    return best;
  }
  return point => Math.sqrt(visit(root, point, Infinity));
}
