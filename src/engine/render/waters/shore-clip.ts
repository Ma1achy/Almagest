import { add, mix, sub, type Vector3 } from '../../../core/math/vec';
import { gridFaces, GROUND_SIDE } from '../debug-picture/sphere';
import type { WaterTile } from './tile';

// The wet part of each face of a tile, cut along the line where the water's depth is nothing.
export function clipWet<V>(tile: WaterTile, pointsM: readonly Vector3[], made: (at: number, wet: number) => V | undefined,
  shored: (a: V, b: V, share: number, pointM: Vector3) => V, emit: (a: V, b: V, c: V, wet: number) => void) {
  const { corners } = tile;
  const shore = (at: number) => add(tile.groundM[at]!, sub(pointsM[at]!, tile.pointsM[at]!));
  gridFaces(GROUND_SIDE, (a, b, c) => {
    const triangle = [a, b, c];
    const wet = triangle.find(at => corners[at]!.clearanceM > 0);
    if (wet === undefined) return;
    const found = triangle.map(at => made(at, wet));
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
