import type { Faces } from '../../run/things/solid';
import { pointGapSquaredM2 } from '../solid/ground/triangles';
import type { Vector3 } from '../solid/geometry/vec';

interface Node {
  low: Vector3; high: Vector3; from: number; until: number;
  left?: Node; right?: Node;
}

export function partition(faces: Faces, limit: number) {
  const { root, order } = build(faces, limit);
  return { root, order };
}

function build({ p, f }: Faces, limit: number) {
  const order = new Uint32Array(f.length / 3);
  const centres = new Float64Array(f.length);
  const triangles = new Float32Array(3 * f.length);
  for (let i = 0; i < order.length; i++) {
    order[i] = i;
    const a = 3 * f[3 * i]!, b = 3 * f[3 * i + 1]!, c = 3 * f[3 * i + 2]!;
    for (let k = 0; k < 3; k++) {
      const x = p[a + k]!, y = p[b + k]!, z = p[c + k]!;
      centres[3 * i + k] = x + y + z;
      triangles[9 * i + k] = x;
      triangles[9 * i + k + 3] = y;
      triangles[9 * i + k + 6] = z;
    }
  }
  function split(from: number, until: number): Node {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = from; i < until; i++) {
      const at = 9 * order[i]!;
      for (let j = at; j < at + 9; j += 3) {
        const x = triangles[j]!, y = triangles[j + 1]!, z = triangles[j + 2]!;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    }
    const low: Vector3 = [x0, y0, z0], high: Vector3 = [x1, y1, z1];
    const node: Node = { from, until, low, high };
    if (until - from <= limit) return node;
    const x = x1 - x0, y = y1 - y0, z = z1 - z0;
    const axis = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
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
  return { root: split(0, order.length), order, triangles };
}

function outside(p: Vector3, box: Node): number {
  const x = Math.max(0, box.low[0] - p[0], p[0] - box.high[0]);
  const y = Math.max(0, box.low[1] - p[1], p[1] - box.high[1]);
  const z = Math.max(0, box.low[2] - p[2], p[2] - box.high[2]);
  return x * x + y * y + z * z;
}

export function distanceTo(faces: Faces): (p: Vector3) => number {
  const { root, order, triangles } = build(faces, 8);
  function visit(node: Node, point: Vector3, best: number): number {
    if (node.left && node.right) {
      const a = outside(point, node.left), b = outside(point, node.right);
      if (Math.min(a, b) < best) best = visit(a <= b ? node.left : node.right, point, best);
      if (Math.max(a, b) < best) best = visit(a <= b ? node.right : node.left, point, best);
      return best;
    }
    for (let i = node.from; i < node.until && best > 0; i++) {
      best = Math.min(best, pointGapSquaredM2(triangles, 9 * order[i]!, point));
    }
    return best;
  }
  return point => Math.sqrt(visit(root, point, Infinity));
}
