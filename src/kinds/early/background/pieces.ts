import { PIECE } from '../ask';
import { LAYER, unit, type Vector3 } from './sky';

/** Numbers of `View` in the shader, and bytes from one copy of it to the next. */
export const RINGS = 1536;
export interface Eye { rows: readonly [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>]; focal: number; width: number; height: number; at: Vector3 }

export function piecesInView(eye: Eye, all: boolean): { row: number; col: number; near: number }[] {
  const out: { row: number; col: number; near: number }[] = [], ahead = eye.rows[2], corner = Math.atan(Math.hypot(eye.width, eye.height) / 2 / eye.focal), far = Math.hypot(...eye.at);
  for (let row = 0; row < RINGS; row += PIECE.rows) for (let col = 0; col < 2 * RINGS; col += PIECE.cols) {
    let least = Infinity;
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
      const th = Math.PI * (1 - (row + a * PIECE.rows / 4) / RINGS), p = Math.PI * (col + b * PIECE.cols / 4) / RINGS, d: Vector3 = [Math.sin(th) * Math.cos(p), Math.sin(th) * Math.sin(p), Math.cos(th)];
      const q = far > 0 ? unit(d.map((x, i) => x * LAYER.middle - eye.at[i]!)) : d;
      least = Math.min(least, Math.acos(Math.min(1, Math.max(-1, -(q[0] * ahead[0]! + q[1] * ahead[1]! + q[2] * ahead[2]!)))));
    }
    if (all || least < corner + .07) out.push({ row, col, near: 40 * (1 - least / Math.PI) });
  }
  return out.sort((a, b) => b.near - a.near);
}
