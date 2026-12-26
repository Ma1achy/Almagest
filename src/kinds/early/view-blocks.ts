/** How the web's matter is cut, and which blocks a view touches. Apart from their maker, so that the page does not load the universe for it. */
import type { Vec3 } from '../../universe/interface';
/** Mpc across a block; its own lattice is that of level 10, half a Mpc. */
export const BLOCK = 16, LEVEL = 10, POINTS = 32, MARGIN = 3, SIDE = 39;
/** Blocks that a view touches, nearest first: those whose matter may stand between `near` and `far`. `eye`: Mpc; rows right, up, ahead; `tan`: half width and height. */
export function blocksInView(eye: ArrayLike<number>, rows: readonly ArrayLike<number>[], tan: readonly [number, number], near: number, far: number, stray = 14): Vec3[] {
  const out: { cell: Vec3; d: number }[] = [], c = [0, 1, 2].map(i => Math.floor(eye[i]! / BLOCK)), n = Math.ceil((far * Math.hypot(1, ...tan) + stray) / BLOCK) + 1, R = BLOCK * .866 + stray;
  const side = tan.map(t => Math.hypot(1, t));
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++) {
    const cell = [c[0]! + x, c[1]! + y, c[2]! + z] as Vec3, m = cell.map((v, i) => (v + .5) * BLOCK - eye[i]!), [r, u, a] = rows.map(q => m[0]! * q[0]! + m[1]! * q[1]! + m[2]! * q[2]!);
    if (a! < near - R || a! > far + R || Math.abs(r!) > a! * tan[0] + R * side[0]! || Math.abs(u!) > a! * tan[1] + R * side[1]!) continue;
    out.push({ cell, d: Math.hypot(...m) });
  }
  return out.sort((p, q) => p.d - q.d).map(o => o.cell);
}

// --- the camera of these views ---
export type Row = [number, number, number];
const cross = (a: Row, b: Row): Row => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: Row): Row => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
/** web_view.py look: rows right, up, ahead. */
export function look(eye: Row, at: Row, up: Row = [0, 0, 1]): [Row, Row, Row] { const f = unit([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]), r = unit(cross(f, up)); return [r, cross(r, f), f]; }
/** Straight between given places. */
export const between = (x: number, xs: readonly number[], ys: readonly number[]) => { if (x <= xs[0]!) return ys[0]!; let i = 0; while (i < xs.length - 2 && x > xs[i + 1]!) i++; return ys[i]! + (ys[i + 1]! - ys[i]!) * Math.min(1, (x - xs[i]!) / (xs[i + 1]! - xs[i]!)); };
