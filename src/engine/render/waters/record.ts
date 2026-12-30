import { add, unit, type Vector3 } from '../../../core/math/vec';
import { eastNorthAt } from '../../../makers/land/waters/compass';
import { clipWet } from './shore-clip';
import type { WaterTile } from './tile';

export interface WaterVertex {
  readonly pointM: Vector3;
  readonly words: readonly number[];
}

const DEPTH_WORD = 3;

// One corner as pass.wgsl's WaterVertex reads it after the point. A dry corner borrows a wet one's water and has no depth.
function corner(tile: WaterTile, at: number, from: number, pointM: Vector3): WaterVertex | undefined {
  const { reading: water, light } = tile.corners[from]!;
  if (!light || !water.liquidRecord) return undefined;
  const direction = unit(tile.groundM[at]!);
  const [east, north] = eastNorthAt(direction);
  const normal = unit(add(add(direction, east, -water.wave.slopeEast), north, -water.wave.slopeNorth));
  const { extinctionRgbPerM, deepReflectanceRgb } = water.column.optics;
  return { pointM, words: [
    ...normal, Math.max(0, tile.corners[at]!.clearanceM),
    ...light.sun, water.wave.unresolvedSlopeVariance,
    ...light.beamNmgy, water.wave.foamShare,
    ...light.skyNmgy, water.wave.freshFoamShare,
    ...extinctionRgbPerM, water.liquidRecord.refractiveIndex,
    ...deepReflectanceRgb, water.iceCoverShare,
  ] };
}

export function waterFaces(tile: WaterTile, pointsM: readonly Vector3[], emit: (a: WaterVertex, b: WaterVertex, c: WaterVertex) => void) {
  clipWet<WaterVertex>(tile, pointsM, (at, wet) => corner(tile, at, tile.corners[at]!.clearanceM > 0 ? at : wet, pointsM[at]!),
    (a, b, share, pointM) => ({ pointM, words: a.words.map((x, i) => i === DEPTH_WORD ? 0 : x + share * (b.words[i]! - x)) }), emit);
}
