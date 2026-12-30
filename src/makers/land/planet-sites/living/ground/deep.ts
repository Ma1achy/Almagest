import { CELLS, direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { ventsNear } from '../crust';
import { cellOf } from '../globe';
import { neighbourhood } from './neighbourhood';
import { COARSE, fieldNode, net, nodeNear, smoothFields, type Living } from './relief';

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
  // source: livingPlaces below -3900 m has high = 40/3 m. Each octave series sums to < 3 amplitudes, gradient noise <= sqrt(3)*5.2423, so even 3*10*(10+28+1) m leaves bank at -45.
  if (!(highM + (highM - lowM) / 2 < -3900)) return false;
  for (let y = top; y <= top + CELLS; y++) for (let x = left; x <= left + CELLS; x++) {
    const d = at(x, y), cell = cellOf(d);
    if (start[cell] !== start[cell + 1] || basins.at[nodeNear(d)]) return false;
  }
  return true;
}
