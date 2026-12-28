import type { Vec3 } from '../../../universe/interface';
const block = { BLOCK: 16, LEVEL: 10, POINTS: 32, MARGIN: 3 } as const;
export const { BLOCK, LEVEL, POINTS, MARGIN } = block;
export const SIDE = POINTS + 1 + 2 * MARGIN;
export function blocksInView(eyeMpc: ArrayLike<number>, rows: readonly ArrayLike<number>[], tan: readonly [number, number], nearMpc: number, farMpc: number, strayMpc = 14): Vec3[] {
  const out: { cell: Vec3; d: number }[] = [], c = [0, 1, 2].map(i => Math.floor(eyeMpc[i]! / BLOCK)), n = Math.ceil((farMpc * Math.hypot(1, ...tan) + strayMpc) / BLOCK) + 1, R = BLOCK * .866 + strayMpc;
  const side = tan.map(t => Math.hypot(1, t));
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) {
    const cell = [c[0]! + x, c[1]! + y, c[2]! + z] as Vec3, m = cell.map((v, i) => (v + .5) * BLOCK - eyeMpc[i]!), [r, u, a] = rows.map(q => m[0]! * q[0]! + m[1]! * q[1]! + m[2]! * q[2]!);
    if (a! < nearMpc - R || a! > farMpc + R || Math.abs(r!) > a! * tan[0] + R * side[0]! || Math.abs(u!) > a! * tan[1] + R * side[1]!) continue;
    out.push({ cell, d: Math.hypot(...m) });
  }
  return out.sort((p, q) => p.d - q.d).map(o => o.cell);
}

export type Row = [number, number, number];
const cross = (a: Row, b: Row): Row => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: Row): Row => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
// source: web_view.py (look)
export function look(eye: Row, at: Row, up: Row = [0, 0, 1]): [Row, Row, Row] { const f = unit([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), r = unit(cross(f, up)); return [r, cross(r, f), f]; }
export const between = (x: number, xs: readonly number[], ys: readonly number[]) => { if (x <= xs[0]!) return ys[0]!; let i = 0; while (i < xs.length - 2 && x > xs[i + 1]!) i++; return ys[i]! + (ys[i + 1]! - ys[i]!) * Math.min(1, (x - xs[i]!) / (xs[i + 1]! - xs[i]!)); };
