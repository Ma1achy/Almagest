import { CELLS, direction, nodeAt } from '../../../core/math/geometry/cube';
import { bubbleLight } from '../../../makers/land/waters/light/bubbles';
import { besideFace } from './surface/chart';
import { drive, type Drive } from './surface/drive';
import type { Bed, WaterTile } from './tile';

export type BubbleRows = readonly (readonly [number, number, number, number])[];
export interface CornerWaves extends Drive { readonly bubbles: BubbleRows }

export function tileWaves(page: Bed, tile: WaterTile): CornerWaves[] {
  if (!tile.raisedM && !tile.corners.some(({ clearanceM }) => clearanceM > 0)) return [];
  const { face, level, i: across, j: down } = page.tile, at = (n: number) => nodeAt(level, (n + 0.5) * CELLS);
  const beside = besideFace(face, direction(face, at(across), at(down)));
  return tile.corners.map(({ reading: { wave, liquidRecord, column, levelUp } }, i) => {
    const light = liquidRecord && bubbleLight(liquidRecord, column.optics.matter);
    return { ...drive(wave, tile.groundM[i]!, page.radiusM, face, beside, levelUp), bubbles: light ? [...light.rows, [...light.turned, wave.significantHeightM]] : [] };
  });
}
