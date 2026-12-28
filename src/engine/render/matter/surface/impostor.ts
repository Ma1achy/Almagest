import { broken } from '../../../../core/result';
import type { Vector3 } from '../../../simulate/solid/geometry/vec';
import { unfolded } from '../../../simulate/surface/ball';

export interface Impostor {
  meshKey: string;
  centreM: Vector3;
  halfWidthM: number;
  sidePx: number;
  directions: number;
  firstLayer: number;
}

export const impostorLayers = {
  materialAndUv: 'rgba16uint',
  normal: 'rg16uint',
  depthAndThicknessM: 'rg16float',
  coverage: 'r8unorm',
} as const;

export function atlasPlan(sidePx: number, directions: number, budgetBytes: number, maxLayers: number) {
  if (!Number.isInteger(sidePx) || sidePx < 1 || !Number.isInteger(directions) || directions < 2 ||
      !Number.isSafeInteger(budgetBytes) || budgetBytes < 0 || !Number.isInteger(maxLayers) || maxLayers < 0)
    broken('Give a positive tile size, at least two samples per axis and nonnegative byte and layer limits', RangeError);
  const layers = directions ** 2, bytes = layers * sidePx ** 2 * (8 + 4 + 4 + 1);
  return { layers, bytes, slots: Math.floor(Math.min(budgetBytes / bytes, maxLayers / layers)) };
}

export function atlasDirection(layer: number, directions: number): Vector3 {
  if (!Number.isInteger(directions) || directions < 2 || !Number.isInteger(layer) || layer < 0 || layer >= directions ** 2)
    broken('Choose a layer inside the octahedral grid', RangeError);
  const x = 2 * (layer % directions) / (directions - 1) - 1;
  const y = 2 * Math.floor(layer / directions) / (directions - 1) - 1;
  return unfolded(x, y);
}
