import { add, len, mix, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { gridFaces, GROUND_SIDE } from '../debug-picture/surface/sphere';
import type { WaterCorner, WaterTile } from './tile';

// source: ESTIMATE, water that would stand no further apart in height than this is one water
const LEVEL_M = 1;

export const levelWith = (pointsM: readonly Vector3[], at: number, wet: number) => scale(unit(pointsM[at]!), len(pointsM[wet]!));

const riseOf = ({ reading }: WaterCorner) => reading.figureRiseM ?? 0, levelOf = ({ reading }: WaterCorner) => reading.stillLevelM;

// source: OURS, a sea lies on under its shores, and the ground of each pixel says where the coast is; cut along its corners the coast was a polygon of 19 px a side. A lake lies on under ground that is higher than it, and is still cut toward ground that is lower
export function clipWet<V>(tile: WaterTile, pointsM: readonly Vector3[], made: (at: number, wet: number) => V | undefined,
  shored: (a: V, b: V, share: number, pointM: Vector3) => V, emit: (a: V, b: V, c: V, wet: number) => void, isHidden: (square: number) => boolean = () => false) {
  const { corners } = tile;
  const shore = (at: number) => add(tile.groundM[at]!, sub(pointsM[at]!, tile.pointsM[at]!));
  const wets = corners.flatMap(({ clearanceM }, at) => clearanceM > 0 ? [at] : []);
  const row = GROUND_SIDE + 1, apart = (at: number, to: number) => Math.hypot(at % row - to % row, Math.floor(at / row) - Math.floor(to / row));
  gridFaces(GROUND_SIDE, (a, b, c, square) => {
    if (isHidden(square)) return;
    const triangle = [a, b, c];
    const own = triangle.find(at => corners[at]!.clearanceM > 0), wet = own ?? wets.reduce<number | undefined>((best, at) => best === undefined || apart(at, a) < apart(best, a) ? at : best, undefined);
    if (wet === undefined) return;
    const levelM = len(tile.pointsM[wet]!) - riseOf(corners[wet]!), isOne = triangle.every(at => Math.abs(levelOf(corners[at]!) - levelOf(corners[wet]!)) < LEVEL_M ||
      own !== undefined && corners[at]!.clearanceM <= 0 && len(tile.groundM[at]!) - riseOf(corners[at]!) > levelM);
    if (!isOne && own === undefined) return;
    const found = triangle.map(at => made(at, wet)), [first, second, third] = found;
    if (isOne) {
      if (first !== undefined && second !== undefined && third !== undefined) emit(first, second, third, wet);
      return;
    }
    const clipped: V[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, at = triangle[i]!, next = triangle[j]!;
      const depthM = corners[at]!.clearanceM, nextDepthM = corners[next]!.clearanceM;
      const here = found[i], there = found[j];
      if (here === undefined || there === undefined) return;
      if (depthM > 0) clipped.push(here);
      if ((depthM > 0) !== (nextDepthM > 0)) {
        const share = depthM / (depthM - nextDepthM);
        clipped.push(shored(here, there, share, mix(shore(at), shore(next), share)));
      }
    }
    for (let i = 1; i + 1 < clipped.length; i++) emit(clipped[0]!, clipped[i]!, clipped[i + 1]!, wet);
  });
}
