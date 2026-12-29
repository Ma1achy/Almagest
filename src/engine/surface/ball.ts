/** A ball of 20 n x n triangles: twin of ball_corner in ../kind.wgsl, and a mesh of it for jobs. */
import { unit } from '../solid/vec';
import type { V3 } from '../../core/matter-types';

const A = 0.525731112, B = 0.850650808;
const POINTS: readonly V3[] = [[-A, B, 0], [A, B, 0], [-A, -B, 0], [A, -B, 0], [0, -A, B], [0, A, B], [0, -A, -B], [0, A, -B], [B, 0, -A], [B, 0, A], [-B, 0, -A], [-B, 0, A]];
const FACES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]] as const;

export function ballCorner(v: number, n: number): V3 {
  const triangle = Math.floor(v / 3), t = triangle % (n * n), r = Math.floor(Math.sqrt(t + 0.5)), k = t - r * r, c = v % 3;
  const face = FACES[Math.min(Math.floor(triangle / (n * n)), 19)]!, up = k % 2 === 0;
  const i = r + (up ? Math.min(c, 1) : Number(c === 1)), j = (k >> 1) + (up ? Number(c === 2) : Math.min(c, 1)), [a, b, d] = face.map(x => POINTS[x]!) as [V3, V3, V3];
  const p = a.map((x, m) => x + ((b[m]! - x) * (i - j) + (d[m]! - x) * j) / n), l = Math.hypot(...p);
  return [p[0]! / l, p[1]! / l, p[2]! / l];
}

/** Shared corners once each: unit vectors, and three numbers a triangle. */
export function ballMesh(n: number): { points: V3[]; index: Uint32Array<ArrayBuffer> } {
  const points: V3[] = [], seen = new Map<string, number>();
  const index = Uint32Array.from({ length: 60 * n * n }, (_, v) => {
    const p = ballCorner(v, n), key = p.map(x => Math.round(x * 1e6)).join();
    let at = seen.get(key);
    if (at === undefined) { at = points.push(p) - 1; seen.set(key, at); }
    return at;
  });
  return { points, index };
}

/** A ball of flat faces lies inside its sphere: this much larger, and it shows the same area from afar (a convex body shows a quarter of its surface on average). */
export function ballSwell(n: number): number {
  let area = 0;
  for (let t = 0; t < 20 * n * n; t++) {
    const [a, b, c] = [0, 1, 2].map(k => ballCorner(3 * t + k, n)) as [V3, V3, V3], u = b.map((x, i) => x - a[i]!), v = c.map((x, i) => x - a[i]!);
    area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return Math.sqrt(4 * Math.PI / area);
}

/** A unit vector in one word: `unfolded(unpack2x16snorm(w))` in the shader. */
export function packNormal(n: V3): number {
  const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]), x = n[0] / l, y = n[1] / l, s = (v: number) => v >= 0 ? 1 : -1;
  const [a, b] = n[2] < 0 ? [(1 - Math.abs(y)) * s(x), (1 - Math.abs(x)) * s(y)] : [x, y], w = (v: number) => Math.round(Math.min(Math.max(v, -1), 1) * 32767) & 0xffff;
  return (w(b) << 16 | w(a)) >>> 0;
}

export function unfolded(x: number, y: number) {
  const z = 1 - Math.abs(x) - Math.abs(y);
  return unit(z >= 0 ? [x, y, z] : [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1), z]);
}
