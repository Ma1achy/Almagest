import { add, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { GROUND_SIDE } from '../debug-picture/surface/sphere';
import type { WaterTile } from './tile';

const ROW = GROUND_SIDE + 1;
const SIDES: readonly (readonly [stepI: number, stepJ: number, at: (n: number) => number])[] = [
  [-1, 0, n => n * ROW], [1, 0, n => n * ROW + GROUND_SIDE], [0, -1, n => n], [0, 1, n => GROUND_SIDE * ROW + n],
];
// source: OURS, a gap between tiles of two sizes is as high as a wave between their corners, and seldom steeper than one in four
const HEM_SLOPE = 0.25;

interface TileName { readonly face: number; readonly level: number; readonly i: number; readonly j: number }

export function openSidesOf({ face, level, i, j }: TileName, drawn: (name: TileName) => boolean): number {
  return SIDES.reduce((open, [stepI, stepJ], side) => open | Number(!drawn({ face, level, i: i + stepI, j: j + stepJ })) << side, 0);
}

export function hems<V extends { readonly pointM: Vector3 }>({ corners }: WaterTile, pointsM: readonly Vector3[], openSides: number,
  made: (at: number) => V | undefined, emit: (a: V, b: V, c: V) => void) {
  SIDES.forEach(([, , at], side) => {
    if (!(openSides >> side & 1)) return;
    for (let n = 0; n < GROUND_SIDE; n++) {
      const [from, to] = [at(n), at(n + 1)];
      if (!(corners[from]!.clearanceM > 0 && corners[to]!.clearanceM > 0)) continue;
      const a = made(from), b = made(to);
      if (!a || !b) continue;
      const deepM = HEM_SLOPE * len(sub(pointsM[to]!, pointsM[from]!));
      const under = (top: V): V => ({ ...top, pointM: add(top.pointM, scale(unit(top.pointM), -deepM)) });
      const [c, d] = [under(a), under(b)];
      emit(a, b, d);
      emit(a, d, c);
    }
  });
}
