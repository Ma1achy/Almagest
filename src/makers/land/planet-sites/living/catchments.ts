import { YEAR_S } from '../../../../universe/time/clock';
import type { WorldClimate, gridOf } from '../../climate';

// source: Jacobian of central projection from a cube face to the unit sphere.
export function areaWeight(dirs: Float32Array, i: number): number {
  const peak = Math.max(Math.abs(dirs[3 * i]!), Math.abs(dirs[3 * i + 1]!), Math.abs(dirs[3 * i + 2]!));
  return peak * peak * peak;
}

export function catchments(climate: WorldClimate['solution'], grid: ReturnType<typeof gridOf>, order: readonly number[],
  dirs: Float32Array, same: Int32Array) {
  const { annualRunoffMYr, seaMask, record, annualPetMYr, annualRainMYr } = climate;
  const weight = new Float64Array(grid.area.length);
  const runs = new Float64Array(same.length), lacks = new Float64Array(same.length);
  const cells = new Int32Array(4), shares = new Float64Array(4);
  const neighbours = (i: number) => grid.four(dirs[3 * i]!, dirs[3 * i + 1]!, dirs[3 * i + 2]!, cells, shares);
  for (const i of order) {
    neighbours(i);
    const area = areaWeight(dirs, i);
    for (let k = 0; k < cells.length; k++) weight[cells[k]!]! += area * shares[k]!;
  }
  const flux = new Float64Array(weight.length), deficit = new Float64Array(weight.length);
  let landRainM3S = 0;
  for (const [j, area] of grid.area.entries()) {
    const landM2 = area * record.radiusM * record.radiusM * (1 - seaMask[j]!);
    const volume = landM2 / YEAR_S;
    flux[j] = volume * annualRunoffMYr[j]!;
    landRainM3S += volume * annualRainMYr[j]!;
    deficit[j] = volume * Math.max(0, annualPetMYr[j]! - annualRainMYr[j]!);
  }
  for (const i of order) {
    neighbours(i);
    const area = areaWeight(dirs, i);
    for (let k = 0; k < cells.length; k++) {
      if (shares[k] === 0) continue;
      const j = cells[k]!, share = area * shares[k]! / weight[j]!;
      runs[i]! += flux[j]! * share;
      lacks[i]! += deficit[j]! * share;
    }
  }
  const coastal = new Map<number, number>();
  for (let i = 0; i < same.length; i++) {
    if (same[i] !== i) continue;
    const j = grid.cellOf(dirs[3 * i]!, dirs[3 * i + 1]!, dirs[3 * i + 2]!);
    if (weight[j] === 0 && flux[j]! > 0 && !coastal.has(j)) {
      coastal.set(j, i);
      runs[i] = flux[j]!;
    }
  }
  return { runs, lacks, landRainM3S, coastal };
}
