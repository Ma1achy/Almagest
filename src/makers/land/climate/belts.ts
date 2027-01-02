import type { ClimateGrid } from './grid';

export const beltAt = (sinLat: number, belts: number) => Math.min(belts - 1, Math.max(0, Math.floor((sinLat + 1) * 0.5 * belts)));

// source: OURS, a coarse grid has belts of latitude with no cell in them, most of all beside the equator; such a belt lies between its neighbours and does not stand at nought
export function beltMeans(
  grid: ClimateGrid, values: ArrayLike<number>, belts: number, counts?: (cell: number) => boolean,
  mean = new Float32Array(belts), weight = new Float32Array(belts),
): Float32Array {
  mean.fill(0);
  weight.fill(0);
  for (let i = 0; i < grid.c; i++) {
    if (counts && !counts(i)) continue;
    const k = beltAt(grid.dir[3 * i + 2]!, belts);
    mean[k] = mean[k]! + values[i]! * grid.area[i]!;
    weight[k] = weight[k]! + grid.area[i]!;
  }
  let known = -1;
  for (let k = 0; k < belts; k++) {
    if (!(weight[k]! > 0)) continue;
    mean[k] = mean[k]! / weight[k]!;
    for (let q = known + 1; q < k; q++) mean[q] = known < 0 ? mean[k]! : mean[known]! + (mean[k]! - mean[known]!) * (q - known) / (k - known);
    known = k;
  }
  if (known >= 0) mean.fill(mean[known]!, known + 1);
  return mean;
}
