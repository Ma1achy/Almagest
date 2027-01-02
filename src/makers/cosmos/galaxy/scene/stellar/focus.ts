import { risingRamp } from '../../../../../core/math/smooth';

// source: the untapered radial support of a camera-starfield level, in cell widths.
export const CORE_CELLS = 1.16;

export function stellarFocusFraction(cellSize: number, distanceToGalaxy: number) {
  return risingRamp(1.15 * cellSize, 2.4 * cellSize, distanceToGalaxy);
}
