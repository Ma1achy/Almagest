import { basinAt } from '../net';
import { CELLS, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { ventsNear } from '../crust';
import { smooth } from '../../../terrain/noise';
import { cellOf, GLOBE_SIDE } from '../globe';
import { neighbourhood } from './neighbourhood';
import { COARSE, fieldNode, net, FOLD_AMPLITUDE, smoothFields, type Living } from './relief';

const BANK_M = -45;
// source: relief.ts livingPlaces, lower than this no part of `high` is that of land
const DEEPEST_LAND_M = -250;
// source: relief.ts livingPlaces over a crust: three octave series of FOLD_AMPLITUDE times high, 0.09 high + 26 and at most 0.37 m. Each sums to < 3 amplitudes and gradient noise <= sqrt(3)*5.2423 < 10.
function roughnessM(gravity: number, baseM: number): number {
  const high = Math.min(9.81 / gravity, 2) * 40 * smooth(-3500, 200, baseM + 400) + 40 / 3;
  return 3 * 10 * (FOLD_AMPLITUDE * high + 0.09 * high + 26 + 0.37);
}

export function deepTile(w: Living, face: number, level: number, i: number, j: number): boolean {
  const { crust, basins, start } = w.globe, stepM = texelM(w.radiusM, level);
  if (!crust || !basins || !smoothFields(w.radiusM, stepM)) return false;
  const { page } = neighbourhood(i, j, level, stepM);
  const at = (x: number, y: number) => direction(face, nodeAt(level, x), nodeAt(level, y));
  if (ventsNear(crust, net(at, page.x0, page.y0, page.nx, page.ny), stepM).length) return false;
  const left = i * CELLS, top = j * CELLS;
  let lowM = Infinity, highM = -Infinity;
  for (let y = -COARSE; y <= CELLS + 2 * COARSE; y += COARSE) {
    for (let x = -COARSE; x <= CELLS + 2 * COARSE; x += COARSE) {
      const h = fieldNode(w, face, level, left + x, top + y)[0]!;
      lowM = Math.min(lowM, h);
      highM = Math.max(highM, h);
    }
  }
  // source: Catmull-Rom negative weight t(1-t)/2 <= 1/8 per axis. Tensor negative mass <= 2(9/8)(1/8) < 1/2.
  const mostM = highM + (highM - lowM) / 2;
  if (!(mostM < DEEPEST_LAND_M) || !(mostM + roughnessM(w.planet.gravity, mostM) < BANK_M)) return false;
  for (let y = top; y <= top + CELLS; y++) for (let x = left; x <= left + CELLS; x++) {
    const d = at(x, y), cell = cellOf(d);
    if (start[cell] !== start[cell + 1] || basinAt(basins.at, GLOBE_SIDE, d)) return false;
  }
  return true;
}
