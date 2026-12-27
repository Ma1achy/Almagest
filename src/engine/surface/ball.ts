/** A ball of 20 n x n triangles, and a mesh of it for jobs. */
import type { V3 as Way } from '../solid/vec';
import { ballCorner as cornerOf, unfolded as unfoldedOf } from './ball.twin';
import type { V3 } from '../../core/matter-types';

/** `ball_corner` and `unfolded` of the shader, written from it (ball.twin.ts). */
export const ballCorner = (v: number, n: number) => cornerOf(v, n) as V3;
export const unfolded = (x: number, y: number) => unfoldedOf([x, y]) as Way;

/** Shared corners once each: unit vectors, and three numbers a triangle. */
export function ballMesh(n: number): { points: V3[]; index: Uint32Array<ArrayBuffer> } {
  const points: V3[] = [], seen = new Map<string, number>(), cells = 8 * n;
  const index = Uint32Array.from({ length: 60 * n * n }, (_, v) => {
    const p = ballCorner(v, n), had = seen.get(p.map(x => Math.round(x * cells)).join());
    if (had !== undefined) return had;
    const at = points.push(p) - 1, [x, y, z] = p.map(c => [Math.floor(c * cells), Math.floor(c * cells) + 1]);
    for (const a of x!) for (const b of y!) for (const c of z!) seen.set([a, b, c].join(), at);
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
