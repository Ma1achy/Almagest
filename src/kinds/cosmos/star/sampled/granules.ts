import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { seconds, type Moment } from '../../../../universe/time/clock';
import { supergranuleCellAt } from '../../../../makers/cosmos/magnetism/star/cells';

// source: measured here, mean and rms of the wall of supergranuleCellAt over 200,000 points
const WALL_MEAN = .2037, WALL_RMS = .1674;

export interface Cells { readonly sizeM: number; readonly lifeS: number; readonly contrastShare: number; readonly superSizeM: number }
export interface CellHere { readonly id: number; readonly signal: number }

export function cellHere(cells: Cells, radiusM: number, seed: number, direction: Vector3, moment: Moment): CellHere {
  const k = radiusM / cells.sizeM;
  const cell = supergranuleCellAt(direction[0] * k, direction[1] * k, direction[2] * k, seed, seconds(moment) / cells.lifeS % 65536);
  return { id: cell.id, signal: (cell.wall - WALL_MEAN) / WALL_RMS };
}

export const resolvedShare = (featureM: number, cellM: number): number => 1 / Math.hypot(1, cellM / featureM);
