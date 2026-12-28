import { UNIVERSE_CELL_PC } from '../../core/physics/frames/coordinates';
import { NOW, placeOf, type Sky } from '../../universe/catalogue/index';
import { spacing } from '../../universe/address/field';
import { LEAST } from '../../universe/catalogue/hosts';
import { TILE, type FarEntries, type LatticeCell, type Vec3 } from '../../universe/interface';
import { webCentreMpc, webRadiusMpc } from './web';

export interface Preparation {
  part: string;
  worker: string;
  madeMs: number;
}

export interface Delivery extends LatticeCell {
  worker: string;
  elapsedMs: number;
  madeMs: number;
  galaxies: number;
  total: number;
}

export function loadWeb(sky: Sky, worker: string, nowMs: () => number,
  deliver: (cell: Delivery, rows: FarEntries) => void, radiusMpc = webRadiusMpc, centreMpc = webCentreMpc) {
  const cells: Delivery[] = [];
  const start = nowMs();
  let total = 0, before = start;
  sky.around(placeOf(centreMpc), radiusMpc, NOW, LEAST[2], (key, rows) => {
    const end = nowMs();
    total += rows.count;
    const cell = { ...key, worker, elapsedMs: end - start, madeMs: end - before, galaxies: rows.count, total };
    cells.push(cell);
    deliver(cell, rows);
    before = nowMs();
  });
  return cells;
}

export function cellBounds(key: LatticeCell) {
  const edge = TILE * spacing(key.level) * UNIVERSE_CELL_PC;
  const lo = key.cell.map(x => x * edge) as Vec3;
  return { level: key.level, lo, edge, missing: false };
}
