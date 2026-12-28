import type { Vector3 } from './geometry/vec';
import { faceOf } from '../../../core/math/geometry/cube';

export function cellsOf(d: Vector3, reach: number, R: number, n: number, each: (face: number, i: number, j: number) => void): void {
  const { face, u, v } = faceOf(d), l2 = 1 + u * u + v * v, du = reach * l2 / (R * Math.sqrt(1 + v * v)) * n / 2 * 1.02, dv = reach * l2 / (R * Math.sqrt(1 + u * u)) * n / 2 * 1.02;
  const x = (u + 1) / 2 * n, y = (v + 1) / 2 * n, x0 = Math.floor(x - du), x1 = Math.floor(x + du), y0 = Math.floor(y - dv), y1 = Math.floor(y + dv);
  if (x0 >= 0 && y0 >= 0 && x1 < n && y1 < n) { for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) each(face, i, j); return; }
  const seen = new Set<number>(), once = (f: number, i: number, j: number) => { const k = (f * n + j) * n + i; if (!seen.has(k)) { seen.add(k); each(f, i, j); } };
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    if (i >= 0 && j >= 0 && i < n && j < n) { once(face, i, j); continue; }
    const a = 2 * (i + 0.5) / n - 1, b = 2 * (j + 0.5) / n - 1, k = face >> 1, q: Vector3 = [0, 0, 0]; q[k] = face & 1 ? -1 : 1; q[(k + 1) % 3] = a; q[(k + 2) % 3] = b;
    const f = faceOf(q), e = Math.floor((f.u + 1) / 2 * n), h = Math.floor((f.v + 1) / 2 * n);
    for (let y = Math.max(h - 1, 0); y <= Math.min(h + 1, n - 1); y++) for (let x = Math.max(e - 1, 0); x <= Math.min(e + 1, n - 1); x++) once(f.face, x, y);
  }
}
